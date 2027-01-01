// The browser rung's plumbing (DD-013). Not under `tests/`: `npm test` stays fast and needs no
// Docker.
//
// Each app is the real thing: the .NET server on its own empty Postgres, its first admin made by
// the create-admin command, and the built client in front with /api passed on to the server.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, request } from 'playwright';
import { preview } from 'vite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const API = join(ROOT, 'server-dotnet/src/Makron.Api');
const DLL = join(API, 'bin/Debug/net10.0/Makron.Api.dll');

export const ADMIN = { email: 'ada@turtle.test', name: 'Ada', password: 'correct horse battery' };
export const COMPANY = 'Turtle AS';

export async function until(check, { timeout = 10000, step = 100 } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    if (await check()) return true;
    if (Date.now() > end) return false;
    await new Promise((ok) => setTimeout(ok, step));
  }
}

/** A port from the OS. On a fixed one, a leftover dev server would answer in the test's place. */
const freePort = () =>
  new Promise((ok, fail) => {
    const probe = createServer();
    probe.on('error', fail);
    probe.listen(0, () => {
      const { port } = probe.address();
      probe.close(() => ok(port));
    });
  });

const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();

/** The running app. Give the result to stopApp, also when a later step fails. */
export async function startApp({ env = {} } = {}) {
  if (!existsSync(DLL)) throw new Error('no built server: run `npm run test:browser`, which builds it');
  const app = { stops: [] };
  try {
    const pg = docker('run', '-d', '--rm', '-e', 'POSTGRES_PASSWORD=test', '-p', '127.0.0.1::5432', 'postgres:18');
    app.stops.push(() => docker('rm', '-f', '-v', pg));
    const pgPort = docker('port', pg, '5432').split(':').pop();
    // Over TCP: while Postgres sets itself up it answers on its socket only, and then restarts.
    const ready = () => {
      try {
        docker('exec', pg, 'pg_isready', '-h', '127.0.0.1');
        return true;
      } catch {
        return false;
      }
    };
    if (!(await until(ready, { timeout: 60000 }))) throw new Error('Postgres did not start');

    const dir = mkdtempSync(join(tmpdir(), 'makron-browser-'));
    app.stops.push(() => rmSync(dir, { recursive: true }));
    const [key, cert, pfx] = ['key.pem', 'cert.pem', 'keys.pfx'].map((name) => join(dir, name));
    const openssl = (...args) => execFileSync('openssl', args, { stdio: 'pipe' });
    openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-subj', '/CN=test');
    openssl('pkcs12', '-export', '-inkey', key, '-in', cert, '-out', pfx, '-passout', 'pass:test');

    const port = await freePort();
    app.api = `http://127.0.0.1:${port}`;
    const options = {
      cwd: API,
      env: {
        ...process.env,
        ConnectionStrings__makron: `Host=127.0.0.1;Port=${pgPort};Database=postgres;Username=postgres;Password=test`,
        KeyCertificate__Path: pfx,
        KeyCertificate__Password: 'test',
        ASPNETCORE_URLS: app.api,
        ...env,
      },
    };
    /** A new company and its admin, as the operator makes them. */
    app.createAdmin = (company, { email, name, password }) =>
      execFileSync('dotnet', [DLL, 'create-admin', '--company', company, '--email', email, '--name', name], {
        ...options,
        input: password + '\n',
        stdio: 'pipe',
      });
    app.createAdmin(COMPANY, ADMIN);
    let log = '';
    /** Starts the server, again after stopServer. */
    app.startServer = async () => {
      const child = spawn('dotnet', [DLL], { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
      app.server = child;
      for (const out of [child.stdout, child.stderr]) out.on('data', (text) => (log += text));
      const answers = () =>
        fetch(`${app.api}/api/health`).then(
          (res) => res.ok,
          () => false,
        );
      if (!(await until(answers, { timeout: 60000 }))) throw new Error('the server did not start:\n' + log);
    };
    app.stopServer = () =>
      new Promise((done) => {
        if (!app.server || app.server.exitCode !== null || app.server.signalCode !== null) return done();
        app.server.once('exit', done);
        app.server.kill();
      });
    app.stops.push(() => app.stopServer());
    await app.startServer();

    const web = await preview({
      root: join(ROOT, 'client'),
      logLevel: 'silent',
      preview: { port: await freePort(), strictPort: true, host: '127.0.0.1', proxy: { '/api': app.api } },
    });
    app.stops.push(() => web.close());
    app.url = web.resolvedUrls.local[0];

    app.browser = await chromium.launch();
    app.stops.push(() => app.browser.close());
    return app;
  } catch (err) {
    await stopApp(app);
    throw err;
  }
}

export async function stopApp(app) {
  for (const stop of (app?.stops ?? []).splice(0).reverse()) await stop();
}

/** A page of its own, in a browser session of its own, at the app's first screen. */
export async function openPage(app, options = {}) {
  const context = await app.browser.newContext({ locale: 'en-US', ...options });
  const page = await context.newPage();
  await page.goto(app.url);
  return page;
}

export async function signIn(page, { email, password } = ADMIN) {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

/** Calls to the API as this person, to set up data without the screens. */
export async function apiAs(app, { email, password } = ADMIN) {
  const http = await request.newContext({ baseURL: app.api });
  const call = async (method, path, data) => {
    const res = await http.fetch(path, { method, data });
    if (!res.ok()) throw new Error(`${method} ${path}: ${res.status()} ${await res.text()}`);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  };
  await call('POST', '/api/login', { email, password });
  return call;
}
