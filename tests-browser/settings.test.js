import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADMIN, apiAs, openPage, signIn, startApp, stopApp, until } from './harness.js';

const CAROL = { email: 'carol@turtle.test', name: 'Carol', password: 'carols long password' };
const button = (scope, name) => scope.getByRole('button', { name, exact: true });

// A toast's text is on the page twice, once for screen readers: hence first() on those.
describe('Settings', () => {
  let app, api, page;
  const section = (name) => page.locator(`[data-tt="settings-${name}"]`);
  const row = (name, text) =>
    section(name)
      .locator('[data-tt="row"]')
      .filter({ has: page.locator(`[value="${text}"]`) });
  const pick = async (combobox, option) => {
    await combobox.click();
    await page.getByRole('option', { name: option }).click();
  };
  const eventually = async (read, check, what) => {
    let last;
    const ok = await until(async () => check((last = await read())));
    expect(ok, `${what}, last seen: ${JSON.stringify(last)}`).toBe(true);
  };
  const project = async (code) => (await api('GET', '/api/projects')).find((p) => p.code === code);

  beforeAll(async () => {
    app = await startApp();
    api = await apiAs(app);
    page = await openPage(app);
    await signIn(page);
    await button(page, 'Settings').click();
  }, 180000);
  afterAll(() => stopApp(app));

  it('a client: made, renamed on leaving the field, and a refused name goes back', async () => {
    const clients = section('clients');
    for (const name of ['Fjellheim', 'Brygga']) {
      await button(clients, 'New client').click();
      await clients.getByPlaceholder('Name').fill(name);
      await clients.getByPlaceholder('Name').press('Enter');
      await row('clients', name).waitFor();
    }
    const field = row('clients', 'Brygga').getByRole('textbox');
    await field.fill('Brygga Digital');
    expect(
      (await api('GET', '/api/clients')).map((c) => c.name),
      'not on each key',
    ).toContain('Brygga');
    await page.keyboard.press('Tab');
    await eventually(
      () => api('GET', '/api/clients'),
      (all) => all.some((c) => c.name === 'Brygga Digital'),
      'renamed',
    );

    const taken = row('clients', 'Brygga Digital').getByRole('textbox');
    await taken.fill('Fjellheim');
    await page.keyboard.press('Enter');
    await page.getByText('An active client already has this name').first().waitFor();
    await row('clients', 'Brygga Digital').waitFor();
  }, 60000);

  it('a field left empty, or with Escape, keeps the stored value', async () => {
    const field = row('clients', 'Fjellheim').getByRole('textbox');
    const sent = [];
    page.on('request', (req) => req.method() === 'PATCH' && sent.push(req.url()));
    await field.fill('');
    await page.keyboard.press('Tab');
    await row('clients', 'Fjellheim').waitFor();
    await field.fill('Something else');
    await page.keyboard.press('Escape');
    await row('clients', 'Fjellheim').waitFor();
    expect((await api('GET', '/api/clients')).some((c) => c.name === 'Something else')).toBe(false);
    expect(sent, 'nothing was sent').toEqual([]);
  }, 60000);

  it('a project: made with a suggested code, moved to a client and back, renamed', async () => {
    const projects = section('projects');
    await button(projects, 'New project').click();
    await projects.getByPlaceholder('Name').fill('Website');
    const code = await projects.getByPlaceholder('Code').inputValue();
    expect(code, 'a code is suggested').toMatch(/^[A-Z]/);
    await projects.getByPlaceholder('Code').fill('web');
    await button(projects, 'Create project').click();
    await row('projects', 'WEB').waitFor();

    await pick(row('projects', 'WEB').getByRole('combobox'), 'Brygga Digital');
    await eventually(
      () => project('WEB'),
      (p) => p.clientName === 'Brygga Digital',
      'has the client',
    );
    await pick(row('projects', 'WEB').getByRole('combobox'), 'no client');
    await eventually(
      () => project('WEB'),
      (p) => p.clientId === null,
      'internal again',
    );

    await row('projects', 'WEB').getByRole('textbox').nth(1).fill('New website');
    await page.keyboard.press('Tab');
    await eventually(
      () => project('WEB'),
      (p) => p.name === 'New website',
      'renamed',
    );
    await page.locator('[data-tt="projects"]').getByText('New website').waitFor();
  }, 60000);

  it('people: added, promoted, and a weak password is refused in words', async () => {
    const users = section('users');
    await button(users, 'New user').click();
    await users.getByPlaceholder('Name').fill(CAROL.name);
    await users.getByPlaceholder('Email').fill(CAROL.email);
    await users.getByPlaceholder('Password').fill('short');
    await button(users, 'Add user').click();
    await users.getByText('The password needs at least 8 characters').waitFor();
    await users.getByPlaceholder('Password').fill(CAROL.password);
    await button(users, 'Add user').click();
    const carol = users.locator('[data-tt="row"]').filter({ hasText: CAROL.email });
    await carol.waitFor();
    const role = async () => (await api('GET', '/api/members')).find((m) => m.email === CAROL.email)?.role;
    await pick(carol.getByRole('combobox'), 'admin');
    await eventually(role, (r) => r === 'admin', 'promoted');
    await pick(carol.getByRole('combobox'), 'employee');
    await eventually(role, (r) => r === 'employee', 'back');

    await button(users, 'New user').click();
    await users.getByPlaceholder('Email').fill(CAROL.email);
    await button(users, 'Add user').click();
    await users.getByText('This person is already in the company').waitFor();
    await button(users, 'New user').click();

    // You cannot demote, deactivate or reset yourself here.
    const ada = users.locator('[data-tt="row"]').filter({ hasText: ADMIN.email });
    expect(await ada.getByRole('combobox').count()).toBe(0);
    expect(await ada.getByRole('button').count()).toBe(0);
  }, 60000);

  it('people on a project, each with rates from a date', async () => {
    await button(row('projects', 'WEB'), 'People').click();
    const people = page.locator('[data-tt="staffing"]');
    await people.getByText('Nobody is on this project yet').waitFor();
    await pick(people.getByRole('combobox', { name: 'Person' }), 'Carol');
    await people.getByPlaceholder('Rate per hour').fill('1 200,50');
    await people.getByLabel('From', { exact: true }).fill('2026-01-01');
    await button(people, 'Add').click();

    const assignments = () => api('GET', '/api/assignments');
    await eventually(assignments, (all) => all[0]?.rates[0]?.rate === 1200.5, 'the rate is stored');
    expect((await assignments())[0].rates).toEqual([{ validFrom: '2026-01-01', rate: 1200.5 }]);

    // Correct a rate, then add a later one.
    const carol = people.locator('[data-tt="person"]').filter({ hasText: 'Carol' });
    await carol.getByRole('textbox', { name: 'Rate from 2026-01-01' }).fill('1300');
    await page.keyboard.press('Tab');
    await eventually(assignments, (all) => all[0].rates[0].rate === 1300, 'corrected');
    await button(carol, 'New rate').click();
    await carol.getByPlaceholder('Rate per hour').fill('abc');
    await carol.getByLabel('From', { exact: true }).fill('2027-01-01');
    await button(carol, 'Save').click();
    await page.getByText('Write the rate as a number, such as 1200').first().waitFor();
    await carol.getByPlaceholder('Rate per hour').fill('1400');
    await button(carol, 'Save').click();
    await eventually(assignments, (all) => all[0].rates.length === 2, 'two rates');
    await button(carol, 'Delete rate').last().click();
    await eventually(assignments, (all) => all[0].rates.length === 1, 'one again');

    // Somebody on the project cannot be added twice.
    await people.getByRole('combobox', { name: 'Person' }).click();
    await page.getByRole('option', { name: 'Ada' }).waitFor();
    expect(await page.getByRole('option', { name: 'Carol' }).count()).toBe(0);
    await page.keyboard.press('Escape');

    await button(carol, 'Take off the project').click();
    await eventually(assignments, (all) => all[0].endedAt !== null, 'ended');
    await carol.getByText('ended').waitFor();
  }, 60000);

  it('archive and restore, and a taken code comes back with a number', async () => {
    await button(row('projects', 'WEB'), 'Archive').click();
    await section('archive').getByText('New website').waitFor();
    await api('POST', '/api/projects', { code: 'WEB', name: 'Another' });
    await button(section('archive'), 'Restore').click();
    await page.getByText('WEB-2 restored').first().waitFor();
    await row('projects', 'WEB-2').waitFor();
  }, 60000);

  it('own task templates, on the own projects, with the keyboard', async () => {
    const [me] = (await api('GET', '/api/members')).filter((m) => m.email === ADMIN.email);
    for (const code of ['APP', 'OPS']) {
      const { id } = await api('POST', '/api/projects', { code, name: code + ' work' });
      await api('POST', '/api/assignments', { memberId: me.id, projectId: id });
    }
    await page.reload();
    await button(page, 'Settings').click();
    const tasks = section('tasks');
    await button(tasks, 'New task').click();
    const dialog = page.getByRole('dialog', { name: 'New task' });
    await dialog.waitFor();
    await page.keyboard.type('Checkout flow');
    const project = dialog.getByRole('combobox');
    // Only projects you are on: WEB is not one of them.
    await project.click();
    await page.getByRole('option').first().waitFor();
    expect(await page.getByRole('option').allTextContents()).toEqual([
      '— no project',
      'APP · APP work',
      'OPS · OPS work',
    ]);
    await page.keyboard.press('ArrowDown');
    // Enter on an option picks it, and does not save the task.
    await page.keyboard.press('Enter');
    await until(async () => (await page.getByRole('listbox').count()) === 0);
    expect(await dialog.count()).toBe(1);
    expect(await api('GET', '/api/templates')).toEqual([]);
    expect(await project.textContent()).toContain('OPS');
    await dialog.getByRole('textbox').first().press('Enter');
    await eventually(
      () => api('GET', '/api/templates'),
      (all) => all[0]?.label === 'Checkout flow',
      'made',
    );
    await until(async () => (await dialog.count()) === 0);

    await row('tasks', 'Checkout flow').getByRole('textbox').fill('Payment flow');
    await page.keyboard.press('Tab');
    await eventually(
      () => api('GET', '/api/templates'),
      (all) => all[0].label === 'Payment flow',
      'renamed',
    );
    // Saving the name kept the project.
    const ops = (await api('GET', '/api/projects')).find((p) => p.code === 'OPS');
    expect((await api('GET', '/api/templates'))[0].assignmentId).toBe(ops.assignmentId);
    await button(row('tasks', 'Payment flow'), 'Delete task').click();
    await eventually(
      () => api('GET', '/api/templates'),
      (all) => all.length === 0,
      'deleted',
    );
  }, 60000);

  it('deactivating somebody asks first, and they can come back', async () => {
    const carol = section('users').locator('[data-tt="row"]').filter({ hasText: CAROL.email });
    const active = async () =>
      (await api('GET', '/api/members')).find((m) => m.email === CAROL.email).deactivatedAt === null;
    await button(carol, 'Deactivate').click();
    await button(page.getByRole('dialog'), 'cancel').click();
    expect(await active()).toBe(true);
    await button(carol, 'Deactivate').click();
    await button(page.getByRole('dialog'), 'Deactivate').click();
    await eventually(active, (yes) => !yes, 'deactivated');
    await button(carol, 'Activate').click();
    await eventually(active, (yes) => yes, 'active again');
  }, 60000);

  it('an employee sees only what is theirs, and changes their password', async () => {
    const own = await openPage(app);
    await signIn(own, CAROL);
    await button(own, 'Settings').click();
    await own.locator('[data-tt="settings-tasks"]').waitFor();
    for (const name of ['clients', 'projects', 'users'])
      expect(await own.locator(`[data-tt="settings-${name}"]`).count(), name).toBe(0);

    const change = async (current, next) => {
      await own.getByPlaceholder('Current password').fill(current);
      await own.getByPlaceholder('New password', { exact: true }).fill(next);
      await own.getByPlaceholder('Repeat new password').fill(next);
      await button(own, 'Change password').click();
    };
    await change('not my password', 'a brand new password');
    await own.getByText('The current password is wrong').waitFor();
    await change(CAROL.password, 'a brand new password');
    await own.getByText('Password changed').first().waitFor();
    await own.reload();
    await button(own, 'Sign out').click();
    await signIn(own, { ...CAROL, password: 'a brand new password' });
    await button(own, 'Sign out').waitFor();
  }, 60000);

  it('the language is remembered in this browser, also one chosen before the rename', async () => {
    const own = await openPage(app);
    await own.evaluate(() => localStorage.setItem('tt_lang', 'no'));
    await own.reload();
    await button(own, 'Logg inn').waitFor();
    await own.getByLabel('E-post').fill(ADMIN.email);
    await own.getByLabel('Passord').fill(ADMIN.password);
    await button(own, 'Logg inn').click();
    await button(own, 'Innstillinger').click();
    await own.getByRole('combobox', { name: 'Språk' }).click();
    await own.getByRole('option', { name: 'English' }).click();
    await button(own, 'Settings').waitFor();
    await own.reload();
    await button(own, 'Settings').waitFor();
  }, 60000);

  it('a save while the server is down keeps what was typed', async () => {
    const field = row('clients', 'Fjellheim').getByRole('textbox');
    await app.stopServer();
    await field.fill('Fjellheim Bygg');
    await page.keyboard.press('Tab');
    await page.getByText('Cannot reach the server').first().waitFor();
    expect(
      await section('clients')
        .getByRole('textbox')
        .evaluateAll((all) => all.map((el) => el.value)),
    ).toContain('Fjellheim Bygg');
    await app.startServer();
    // Leaving the field again saves it.
    await section('clients')
      .getByRole('textbox')
      .evaluateAll((all) => all.find((el) => el.value === 'Fjellheim Bygg').focus());
    await page.keyboard.press('Tab');
    await eventually(
      () => api('GET', '/api/clients'),
      (all) => all.some((c) => c.name === 'Fjellheim Bygg'),
      'saved',
    );
  }, 90000);
});
