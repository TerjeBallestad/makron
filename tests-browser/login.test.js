import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, apiAs, openPage, signIn, startApp, stopApp } from './harness.js';

const BOB = { email: 'bob@other.test', name: 'Bob', password: 'another long password' };
const CAROL = { email: 'carol@both.test', name: 'Carol', password: 'carols long password' };

const signInButton = (page) => page.getByRole('button', { name: 'Sign in', exact: true });
const signOut = (page) => page.getByRole('button', { name: 'Sign out', exact: true });
const projects = (page) => page.locator('[data-tt="projects"]');

describe('login and frame', () => {
  let app;
  beforeAll(async () => {
    app = await startApp();
    app.createAdmin('Other AS', BOB);
    const [ada, bob] = [await apiAs(app), await apiAs(app, BOB)];
    const internal = await ada('POST', '/api/projects', { name: 'Website', code: 'WEB' });
    await bob('POST', '/api/projects', { name: 'Warehouse', code: 'WARE' });
    // Carol is an employee in both, and on one project in Turtle AS.
    const carol = await ada('POST', '/api/members', { ...CAROL, role: 'employee' });
    await bob('POST', '/api/members', { email: CAROL.email, role: 'employee' });
    await ada('POST', '/api/assignments', { memberId: carol.id, projectId: internal.id });
    await ada('POST', '/api/projects', { name: 'Secret plan', code: 'PLAN' });
  }, 180000);
  afterAll(() => stopApp(app));

  it('an admin signs in, sees the frame, stays signed in after a reload, and signs out', async () => {
    const page = await openPage(app);
    await signIn(page);
    await signOut(page).waitFor();
    for (const name of ['Today', 'This week', 'Reports', 'Invoice', 'Review', 'Settings'])
      expect(await page.getByRole('button', { name, exact: true }).count(), name).toBe(1);
    await projects(page).getByText('Website').waitFor();
    expect(await projects(page).getByText('Warehouse').count(), "another company's project").toBe(0);
    expect(await page.getByText('Turtle AS').count()).toBe(1);

    await page.reload();
    await signOut(page).click();
    await signInButton(page).waitFor();
    await page.reload();
    await signInButton(page).waitFor();
  }, 60000);

  it('a wrong password says so, and the right one works after it', async () => {
    const page = await openPage(app);
    await signIn(page, { ...ADMIN, password: 'not the password' });
    await page.getByText('Wrong email or password').waitFor();
    await signIn(page);
    await signOut(page).waitFor();
  }, 60000);

  it('somebody in two companies chooses one, and can change it', async () => {
    const page = await openPage(app);
    await signIn(page, CAROL);
    await page.getByRole('button', { name: 'Turtle AS', exact: true }).click();
    await projects(page).getByText('Website').waitFor();
    // An employee sees their own projects and no admin screens.
    expect(await projects(page).getByText('Secret plan').count()).toBe(0);
    for (const name of ['Invoice', 'Review'])
      expect(await page.getByRole('button', { name, exact: true }).count(), name).toBe(0);

    await page.getByRole('combobox', { name: 'Company' }).click();
    await page.getByRole('option', { name: 'Other AS' }).click();
    await projects(page).getByText('No projects yet').waitFor();
    expect(await projects(page).getByText('Website').count(), 'the first company is gone').toBe(0);
  }, 60000);

  it('a second person in the same browser never sees the first one', async () => {
    const page = await openPage(app);
    await signIn(page);
    await projects(page).getByText('Website').waitFor();
    await signOut(page).click();
    await signInButton(page).waitFor();
    // Hold the projects back: whatever shows before the answer is left over.
    let release;
    const held = new Promise((ok) => (release = ok));
    await page.route('**/api/projects', async (route) => {
      await held;
      await route.continue();
    });
    await signIn(page, BOB);
    await signOut(page).waitFor();
    expect(await page.getByText('Website').count()).toBe(0);
    release();
    await projects(page).getByText('Warehouse').waitFor();
  }, 60000);

  it('a session that ends while the app is open leads to the login', async () => {
    const page = await openPage(app);
    await signIn(page);
    await signOut(page).waitFor();
    await page.context().clearCookies();
    // Coming back to the tab asks the server again.
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
    await signInButton(page).waitFor();
  }, 60000);

  it('a tab follows when another tab signs in as somebody else', async () => {
    const page = await openPage(app);
    await signIn(page);
    await projects(page).getByText('Website').waitFor();
    const other = await page.context().newPage();
    await other.goto(app.url);
    await signOut(other).click();
    await signIn(other, BOB);
    await projects(other).getByText('Warehouse').waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')));
    await projects(page).getByText('Warehouse').waitFor();
    expect(await page.getByText('Website').count()).toBe(0);
  }, 60000);

  it('the frame is in Norwegian for a Norwegian browser', async () => {
    const page = await openPage(app, { locale: 'nb-NO' });
    await page.getByRole('button', { name: 'Logg inn', exact: true }).waitFor();
  }, 60000);
});

describe('a server in trouble', () => {
  let app;
  beforeAll(async () => {
    app = await startApp({ env: { LoginLimits__PerAccount: '2' } });
  }, 180000);
  afterAll(() => stopApp(app));

  it('too many attempts says to wait, and not that the password is wrong', async () => {
    const page = await openPage(app);
    for (let i = 0; i < 2; i++) {
      await signIn(page, { email: 'eve@evil.test', password: 'guess number ' + i });
      await page.getByText('Wrong email or password').waitFor();
    }
    await signIn(page, { email: 'eve@evil.test', password: 'guess number 3' });
    await page.getByText('Too many attempts').waitFor();
  }, 60000);

  it('a server that is down is not a logout, and the app comes back by itself', async () => {
    const page = await openPage(app);
    await signIn(page);
    await signOut(page).waitFor();
    // The client loads and its first question gets no answer.
    await page.route('**/api/**', (route) => route.abort());
    await page.reload();
    await page.getByText('Cannot reach the server').waitFor();
    expect(await signInButton(page).count()).toBe(0);
    await page.unroute('**/api/**');
    await signOut(page).waitFor({ timeout: 30000 });
  }, 120000);
});
