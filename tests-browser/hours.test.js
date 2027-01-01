// Today and Week, on the real .NET server. Dates are Oslo's, the time zone of a new company, here
// and in the browser.
process.env.TZ = 'Europe/Oslo';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import MK from '../client/src/i18n.ts';
import { ADMIN, apiAs, openPage, signIn, startApp, stopApp, until } from './harness.js';

const EVA = { email: 'eva@turtle.test', name: 'Eva', password: 'evas long password' };
const OSLO = { timezoneId: 'Europe/Oslo' };
const button = (scope, name) => scope.getByRole('button', { name, exact: true });

describe('Today and Week', () => {
  let app, ada, eva, page, web, ops, evaId, evasSession;
  const today = () => MK.todayStr();
  const nowMin = () => new Date().getHours() * 60 + new Date().getMinutes();
  const lastMonday = () => MK.weekDates(MK.addDays(today(), -7))[0];

  // `who` is the grid's page: Eva's, unless a test gives another one.
  const rows = (who = page) => who.locator('[data-tt="entry-row"]');
  const cell = (row, name) => row.getByRole('textbox', { name, exact: true });
  const newRow = (who = page) => who.getByRole('textbox', { name: 'New row' }).first();
  const focused = (who = page) => who.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  const stored = (day = today()) => eva('GET', `/api/entries?from=${day}&to=${day}`);
  const timer = async () => (await eva('GET', '/api/timer')).timer;
  const eventually = async (read, check, what) => {
    let last;
    const ok = await until(async () => check((last = await read())));
    expect(ok, `${what}, last seen: ${JSON.stringify(last)}`).toBe(true);
    return last;
  };
  const add = async (time, who = page) => {
    await newRow(who).fill(time);
    await who.keyboard.press('Enter');
  };
  const pickTask = async (row, name) => {
    await cell(row, 'task').focus();
    await page.keyboard.type(name);
    await page.keyboard.press('Enter');
  };
  const log = (more) => eva('POST', '/api/entries', { assignmentId: web, date: today(), minutes: 60, ...more });
  const lastWeek = async (who = page) => {
    await button(who, 'This week').click();
    await button(who, 'Previous week').click();
    await button(who, 'this week').waitFor();
    await who.locator('[data-state]').first().waitFor();
  };

  beforeAll(async () => {
    app = await startApp();
    ada = await apiAs(app);
    await ada('POST', '/api/members', { ...EVA, role: 'employee' });
    const members = await ada('GET', '/api/members');
    evaId = members.find((m) => m.email === EVA.email).id;
    const project = async (code, name) => (await ada('POST', '/api/projects', { code, name })).id;
    const on = async (memberId, projectId) => (await ada('POST', '/api/assignments', { memberId, projectId })).id;
    const webId = await project('WEB', 'Website');
    web = await on(evaId, webId);
    ops = await on(evaId, await project('OPS', 'Operations'));
    await ada('PUT', `/api/assignments/${web}/rates/2020-01-01`, { rate: 1000 });
    const own = await on(members.find((m) => m.email === ADMIN.email).id, webId);
    await ada('PUT', `/api/assignments/${own}/rates/2020-01-01`, { rate: 1200 });
    await ada('POST', '/api/templates', { label: 'Advice', assignmentId: own });
    eva = await apiAs(app, EVA);
    await eva('POST', '/api/templates', { label: 'Design', assignmentId: web });
    await eva('POST', '/api/templates', { label: 'Patching', assignmentId: ops });
    // One login for all the tests: the server limits them.
    page = await openPage(app, OSLO);
    await signIn(page, EVA);
    await newRow().waitFor();
    evasSession = { ...OSLO, storageState: { cookies: await page.context().cookies(), origins: [] } };
  }, 180000);
  afterAll(() => stopApp(app));

  // Each test starts on Today with nothing logged and nothing in the browser.
  beforeEach(async () => {
    if (await timer()) await eva('DELETE', '/api/timer');
    for (const { start } of await eva('GET', `/api/segments?from=${lastMonday()}&to=${today()}`)) {
      await ada('POST', `/api/members/${evaId}/segments/${start}/release`);
      await eva('POST', `/api/segments/${start}/withdraw`);
    }
    for (const { id } of await eva('GET', `/api/entries?from=${lastMonday()}&to=${MK.addDays(today(), 1)}`))
      await eva('DELETE', `/api/entries/${id}`);
    await page.context().close();
    page = await openPage(app, evasSession);
    await newRow().waitFor();
  }, 60000);

  it('a row without a project stays in the browser until it gets one', async () => {
    await add('9-10:30');
    await rows().getByText('not saved: needs a project').waitFor();
    expect(await until(async () => (await focused()) === 'task'), 'the task is next').toBe(true);
    await cell(rows(), 'note').fill('Sketches');
    await page.keyboard.press('Tab');
    await page.reload();
    await rows().getByText('not saved: needs a project').waitFor();
    expect(await cell(rows(), 'time').inputValue()).toBe('09:00→10:30');
    expect(await cell(rows(), 'note').inputValue()).toBe('Sketches');
    expect(await stored(), 'the server has nothing').toEqual([]);

    await pickTask(rows(), 'design');
    const [entry] = await eventually(stored, (all) => all.length === 1, 'saved');
    expect(entry).toMatchObject({ start: '09:00:00', end: '10:30:00', label: 'Design', note: 'Sketches' });
    expect(entry.assignmentId).toBe(web);
    await until(async () => (await page.getByText('not saved').count()) === 0);
    await page.reload();
    await cell(rows(), 'time').waitFor();
    expect(await rows().count(), 'one row, not a draft and an entry').toBe(1);
  }, 60000);

  it('typing goes on while the row is saved', async () => {
    await add('2h');
    // Hold the answer, and type the note before it comes.
    let release;
    const held = new Promise((ok) => (release = ok));
    await page.route('**/api/entries', async (route) => {
      const response = await route.fetch();
      await held;
      await route.fulfill({ response });
    });
    await pickTask(rows(), 'design');
    expect(await until(async () => (await focused()) === 'note'), 'the note is next').toBe(true);
    await page.keyboard.type('first ');
    release();
    await eventually(stored, (all) => all.length === 1, 'saved');
    await page.waitForLoadState('networkidle');
    await page.keyboard.type('draft');
    expect(await cell(rows(), 'note').inputValue()).toBe('first draft');
    await page.keyboard.press('Enter');
    await eventually(stored, (all) => all[0]?.note === 'first draft', 'the note is saved');
    expect(await rows().count()).toBe(1);
  }, 60000);

  it('nothing can be typed before the tasks are here', async () => {
    let release;
    const held = new Promise((ok) => (release = ok));
    await page.route('**/api/templates', async (route) => {
      await held;
      await route.continue();
    });
    const hours = page.waitForResponse((res) => res.url().includes('/api/segments'));
    await page.reload();
    await hours;
    await page.waitForTimeout(500);
    expect(await newRow().count()).toBe(0);
    release();
    await newRow().waitFor();
  }, 60000);

  it('leaving a cell twice during one save sends it once', async () => {
    await log({ label: 'Design' });
    await page.reload();
    const sent = [];
    let release;
    const held = new Promise((ok) => (release = ok));
    await page.route('**/api/entries/*', async (route) => {
      sent.push(route.request().postData());
      await held;
      await route.continue();
    });
    const note = cell(rows(), 'note');
    await note.fill('Once');
    await page.keyboard.press('Enter');
    await until(() => sent.length === 1);
    await note.focus();
    await page.keyboard.press('Enter');
    release();
    await eventually(stored, ([e]) => e.note === 'Once', 'saved');
    await page.waitForTimeout(500);
    expect(sent.length).toBe(1);
  }, 60000);

  it('the next row of the day continues the last project', async () => {
    await log({ label: 'Design' });
    await page.reload();
    await rows().waitFor();
    await add('45m');
    const all = await eventually(stored, (list) => list.length === 2, 'saved at once');
    expect(all.map((e) => [e.assignmentId, e.label, e.minutes])).toEqual([
      [web, 'Design', 60],
      [web, 'Design', 45],
    ]);
  }, 60000);

  it('a time: edited, refused in the cell when it is not one, and back with Escape', async () => {
    await log({ label: 'Design' });
    await page.reload();
    const time = cell(rows(), 'time');
    const sent = [];
    page.on('request', (req) => req.method() === 'PATCH' && sent.push(req.postData()));
    await time.fill('soon');
    await page.keyboard.press('Enter');
    expect(await focused(), 'stays in the cell').toBe('time');
    await page.keyboard.press('Escape');
    expect(await time.inputValue()).toBe('1h');
    await time.fill('10-10');
    await page.keyboard.press('Enter');
    expect(await focused(), 'no time at all').toBe('time');
    await time.fill('23-1');
    await page.keyboard.press('Enter');
    await eventually(stored, ([e]) => e.start === '23:00:00' && e.minutes === 120, 'over midnight');
    await time.fill('3h');
    await page.keyboard.press('Tab');
    await eventually(stored, ([e]) => e.start === null && e.minutes === 180, 'a duration');
    expect(sent.length, 'one save for each change').toBe(2);
  }, 60000);

  it('the task list: a new task from the grid, and nothing from an ended project', async () => {
    await add('1h');
    await cell(rows(), 'task').fill('Research');
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'New task' });
    await button(dialog, 'create task').click();
    await eventually(stored, ([e]) => e?.label === 'Research', 'the row has the new task');
    const made = (await eva('GET', '/api/templates')).find((t) => t.label === 'Research');
    expect(made.assignmentId).not.toBe(null);
    await eva('DELETE', `/api/templates/${made.id}`);

    const old = (await ada('POST', '/api/projects', { code: 'OLD', name: 'Old' })).id;
    const ended = (await ada('POST', '/api/assignments', { memberId: evaId, projectId: old })).id;
    await eva('POST', '/api/templates', { label: 'Old work', assignmentId: ended });
    await ada('POST', `/api/assignments/${ended}/end`);
    await page.reload();
    await cell(rows(), 'task').focus();
    await rows().getByText('Patching').waitFor();
    expect(await rows().getByText('Old work').count()).toBe(0);
  }, 60000);

  it('deleting: the button, and backspace on an empty time', async () => {
    await log({ label: 'Design' });
    await log({ label: 'Patching' });
    await page.reload();
    await rows().nth(1).hover();
    await button(rows().nth(1), 'Delete entry').click();
    await eventually(stored, (all) => all.length === 1 && all[0].label === 'Design', 'one left');
    await until(async () => (await rows().count()) === 1);
    await cell(rows(), 'time').fill('');
    await page.keyboard.press('Backspace');
    await eventually(stored, (all) => all.length === 0, 'none left');
    await add('1h');
    await rows().hover();
    await button(rows(), 'Delete entry').click();
    await until(async () => (await rows().count()) === 0);
    await page.reload();
    await newRow().waitFor();
    expect(await rows().count(), 'a draft too').toBe(0);
  }, 60000);

  // These use times a few minutes ago, so they cannot run in the first minutes after midnight.
  it('the timer: started in the grid, one at a time, and stopped from the top bar', async () => {
    const ago = (min) => MK.fmtT(nowMin() - min);
    const started = ago(5);
    await add(started + '→');
    await pickTask(rows(), 'design');
    const running = await eventually(timer, (t) => t !== null, 'runs on the server');
    expect(running).toMatchObject({ assignmentId: web, label: 'Design' });
    expect(MK.fmtT(new Date(running.startedAt).getHours() * 60 + new Date(running.startedAt).getMinutes())).toBe(
      started,
    );
    const bar = page.locator('[data-tt="running"]');
    await bar.getByText(/^WEB [56]m$/).waitFor();

    await add(ago(2) + '→');
    await pickTask(rows().nth(1), 'patching');
    await page.getByText('A timer is already running').first().waitFor();
    await rows().nth(1).getByText('not saved: needs a project').waitFor();
    await rows().nth(1).hover();
    await button(rows().nth(1), 'Delete entry').click();

    await cell(rows().first(), 'note').fill('Live');
    await rows()
      .first()
      .evaluate((el) => (el.dataset.same = 'yes'));
    await button(bar, 'stop').click();
    const [entry] = await eventually(stored, (all) => all.length === 1, 'an entry');
    expect(entry).toMatchObject({ start: started + ':00', note: 'Live' });
    expect(await timer()).toBe(null);
    await until(async () => (await bar.count()) === 0);
    expect(await rows().count()).toBe(1);
    expect(await rows().getAttribute('data-same'), 'the same row, so a cell in it keeps its focus').toBe('yes');
  }, 60000);

  it('the timer: a typed end finishes it, and a time without an end runs again', async () => {
    const startedAt = new Date(Date.now() - 5 * 60_000).toISOString();
    await eva('POST', '/api/timer', { assignmentId: web, label: 'Design', note: 'Kept', startedAt });
    await page.reload();
    await cell(rows(), 'time').fill('08:00-11:00');
    await page.keyboard.press('Enter');
    const [entry] = await eventually(stored, (all) => all[0]?.minutes === 180, 'with the typed time');
    expect(entry).toMatchObject({ start: '08:00:00', label: 'Design', note: 'Kept' });
    expect(await timer()).toBe(null);

    await cell(rows(), 'time').fill(MK.fmtT(nowMin() - 1) + '→');
    await page.keyboard.press('Enter');
    await eventually(timer, (t) => t?.label === 'Design' && t.note === 'Kept', 'runs');
    await eventually(stored, (all) => all.length === 0, 'and is not counted twice');
    expect(await rows().count()).toBe(1);
  }, 60000);

  it('a week: submitted, read-only, withdrawn, and approved', async () => {
    const day = lastMonday();
    await log({ date: day, label: 'Design', note: 'Monday' });
    await lastWeek();
    const segment = page.locator('[data-state]').first();
    await rows().waitFor();

    // A row that is only in this browser is not part of what the admin sees.
    await add('30m');
    await until(async () => (await stored(day)).length === 2);
    await add('15m');
    await until(async () => (await stored(day)).length === 3);
    await page.evaluate(
      ([id, company, date]) =>
        localStorage.setItem(
          `mk_drafts_${id}_${company}`,
          JSON.stringify([
            { key: 'd', kind: 'draft', date, start: null, end: null, minutes: 20, label: '', note: 'Loose' },
          ]),
        ),
      [...(await eva('GET', '/api/me').then((me) => [me.id, me.companyId])), day],
    );
    await page.reload();
    await lastWeek();
    await button(segment, 'submit').click();
    await page.getByText('Some rows have no project').first().waitFor();
    expect(await segment.getAttribute('data-state')).toBe('open');
    const loose = rows().filter({ hasText: 'not saved' });
    await loose.hover();
    await button(loose, 'Delete entry').click();
    await until(async () => (await loose.count()) === 0);

    await button(segment, 'submit').click();
    await page.locator('[data-state="submitted"]').waitFor();
    const locked = page.locator('[data-tt="locked-row"]');
    await locked.first().waitFor();
    expect(await locked.count()).toBe(3);
    expect(await locked.getByRole('textbox').count()).toBe(0);

    await button(segment, 'withdraw').click();
    await rows().first().waitFor();
    await button(segment, 'submit').click();
    await page.locator('[data-state="submitted"]').waitFor();
    await ada('POST', `/api/members/${evaId}/segments/${day}/approve`);
    await page.reload();
    await lastWeek();
    await page.locator('[data-state="approved"]').waitFor();
    expect(await button(segment, 'withdraw').count()).toBe(0);
  }, 90000);

  it('only an admin sees what is billable, and can change it', async () => {
    await log({ label: 'Design' });
    await page.reload();
    await rows().waitFor();
    expect(await rows().getByRole('button', { name: 'billable' }).count()).toBe(0);
    expect(await page.locator('[data-tt="grid-footer"]').textContent()).not.toMatch(/billable|kr/);

    const own = await openPage(app, OSLO);
    await signIn(own);
    await add('1h30m', own);
    await own.keyboard.type('advice');
    await own.keyboard.press('Enter');
    const footer = own.locator('[data-tt="grid-footer"]');
    await footer.getByText('1 800 kr').waitFor();
    await rows(own).getByRole('button', { name: 'billable' }).click();
    await footer.getByText('· 0 kr').waitFor();
    await own.context().close();
  }, 60000);

  it('the rows of one person do not show for the next one in the same browser', async () => {
    await add('1h');
    await rows().getByText('not saved').waitFor();
    await button(page, 'Sign out').click();
    await signIn(page);
    await newRow().waitFor();
    expect(await page.getByText('not saved').count()).toBe(0);
    await button(page, 'Sign out').click();
    await signIn(page, EVA);
    await rows().getByText('not saved').waitFor();
  }, 60000);

  it('a tap on a touch screen shows the delete button of that row', async () => {
    await log({ label: 'Design' });
    await log({ label: 'Patching' });
    const touch = await openPage(app, { ...evasSession, hasTouch: true, isMobile: true });
    await rows(touch).nth(1).waitFor();
    // Not getByRole: a hidden button is out of the accessibility tree.
    const visibility = (row) =>
      rows(touch)
        .nth(row)
        .locator('button[aria-label="Delete entry"]')
        .evaluate((el) => getComputedStyle(el).visibility);
    expect(await visibility(1)).toBe('hidden');
    await cell(rows(touch).nth(1), 'time').tap();
    await eventually(
      () => visibility(1),
      (now) => now === 'visible',
      'shown',
    );
    expect(await visibility(0)).toBe('hidden');
    await touch.context().close();
  }, 60000);

  it('a change while the server is down keeps what was typed, and leaving the cell again saves it', async () => {
    await log({ label: 'Design' });
    await page.reload();
    const note = cell(rows(), 'note');
    await note.waitFor();
    await app.stopServer();
    await note.fill('Typed offline');
    await page.keyboard.press('Enter');
    await page.getByText('Cannot reach the server').first().waitFor();
    expect(await note.inputValue()).toBe('Typed offline');
    await app.startServer();
    await note.focus();
    await page.keyboard.press('Enter');
    await eventually(stored, ([e]) => e.note === 'Typed offline', 'saved');
  }, 90000);
});
