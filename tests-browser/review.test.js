// Review, Reports, the invoice basis and the project page, on the real .NET server.
process.env.TZ = 'Europe/Oslo';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import MK from '../client/src/i18n.ts';
import { ADMIN, apiAs, openPage, signIn, startApp, stopApp, until } from './harness.js';

const EVA = { email: 'eva@turtle.test', name: 'Eva', password: 'evas long password' };
const BO = { email: 'bo@turtle.test', name: 'Bo', password: 'bos long password' };
const OSLO = { timezoneId: 'Europe/Oslo' };
const button = (scope, name) => scope.getByRole('button', { name, exact: true });

const monthsAgo = (count) => {
  const now = new Date();
  return MK.dateStr(new Date(now.getFullYear(), now.getMonth() - count, 1)).slice(0, 7);
};
// The first of a month is always the start of a segment.
const LAST = monthsAgo(1) + '-01';
const OLD = monthsAgo(30) + '-01';

describe('Review, Reports, Invoice and the project page', () => {
  let app, ada, eva, page, evasPage, acme, webId, ids, work;

  const eventually = async (read, check, what) => {
    let last;
    const ok = await until(async () => check((last = await read())));
    expect(ok, `${what}, last seen: ${JSON.stringify(last)}`).toBe(true);
    return last;
  };
  const entriesOf = (who, day = LAST) => ada('GET', `/api/entries?from=${day}&to=${day}&memberId=${ids[who]}`);
  const log = (who, more) =>
    ada('POST', '/api/entries', {
      assignmentId: work[who],
      date: LAST,
      minutes: 60,
      label: 'Design',
      note: '',
      ...more,
    });
  const approval = async (who, day = LAST) =>
    (await ada('GET', `/api/segments?from=${day}&to=${day}&memberId=${ids[who]}`))[0].approvedAt;
  const submit = (call, day = LAST) => call('POST', `/api/segments/${day}/submit`);

  const go = (name, who = page) => who.locator('aside').getByText(name, { exact: true }).first().click();
  const chips = () => page.locator('main section button[data-state]');
  const panel = () => page.locator('[data-tt="segment-panel"]');
  const rows = () => page.locator('[data-tt="review-row"]');
  const cell = (row, name) => row.getByRole('textbox', { name, exact: true });
  const person = (name) => page.locator('main nav button', { hasText: name });
  const review = async (name) => {
    await page.reload();
    await go('Review');
    await person(name).click();
    await chips().first().waitFor();
  };
  // Money has spaces that do not break, which a test cannot tell from others.
  const plain = (text) => text.replace(/\s/g, ' ');
  const texts = async (locator) => (await locator.allTextContents()).map(plain);
  const text = async (locator) => plain(await locator.textContent());

  beforeAll(async () => {
    app = await startApp();
    ada = await apiAs(app);
    for (const who of [EVA, BO]) await ada('POST', '/api/members', { ...who, role: 'employee' });
    const members = await ada('GET', '/api/members');
    ids = Object.fromEntries(
      [ADMIN, EVA, BO].map(({ name, email }) => [name, members.find((m) => m.email === email).id]),
    );
    acme = (await ada('POST', '/api/clients', { name: 'Acme' })).id;
    webId = (await ada('POST', '/api/projects', { code: 'WEB', name: 'Website', clientId: acme })).id;
    const ops = (await ada('POST', '/api/projects', { code: 'OPS', name: 'Operations' })).id;
    const on = async (memberId, projectId) => (await ada('POST', '/api/assignments', { memberId, projectId })).id;
    work = {};
    for (const name of ['Ada', 'Eva', 'Bo']) {
      work[name] = await on(ids[name], webId);
      await ada('PUT', `/api/assignments/${work[name]}/rates/2020-01-01`, { rate: 1000 });
    }
    work.evasOps = await on(ids.Eva, ops);
    eva = await apiAs(app, EVA);
    page = await openPage(app, OSLO);
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await signIn(page);
    evasPage = await openPage(app, OSLO);
    await signIn(evasPage, EVA);
    for (const one of [page, evasPage]) await one.locator('aside').waitFor();
  }, 180000);
  afterAll(() => stopApp(app));

  beforeEach(async () => {
    await page.unrouteAll();
    for (const [who, call] of [
      ['Ada', ada],
      ['Eva', eva],
      ['Bo', null],
    ])
      for (const day of [LAST, OLD]) {
        await ada('POST', `/api/members/${ids[who]}/segments/${day}/release`);
        if (call) await call('POST', `/api/segments/${day}/withdraw`);
        for (const { id } of await entriesOf(who, day)) await ada('DELETE', `/api/entries/${id}`);
      }
    for (const call of [ada, eva])
      for (const { id } of await call('GET', `/api/entries?from=${MK.todayStr()}&to=${MK.todayStr()}`))
        await call('DELETE', `/api/entries/${id}`);
  }, 60000);

  it('submitted hours wait in the sidebar, are approved, and are released again', async () => {
    await log('Eva', { note: 'Sketches' });
    await submit(eva);
    await review('Eva');
    const nav = page.locator('aside .nav-row', { hasText: 'Review' });
    await nav.getByText('1', { exact: true }).waitFor();
    await person('Eva').getByText('1 waiting').waitFor();
    await chips().click();
    await panel().getByText('1h · 1 000 kr').waitFor();

    await button(panel(), 'Approve').click();
    await page.locator('main section [data-state="approved"]').waitFor();
    expect(await approval('Eva')).not.toBe(null);
    expect(await until(async () => (await nav.textContent()) === 'Review'), 'nothing waits').toBe(true);
    expect(await rows().getByRole('textbox').count(), 'approved hours are read-only').toBe(0);
    expect(await rows().textContent()).toContain('Sketches');

    await button(panel(), 'Release').click();
    await page.locator('main section [data-state="submitted"]').waitFor();
    expect(await approval('Eva')).toBe(null);
    await cell(rows(), 'note').waitFor();
  }, 60000);

  it('a correction is saved when the admin leaves the field, and is marked', async () => {
    await log('Eva', { label: 'Design', note: 'Sketches' });
    // Logged by an admin, so it has the mark already. Eva's own does not.
    for (const { id } of await entriesOf('Eva')) await ada('DELETE', `/api/entries/${id}`);
    await eva('POST', '/api/entries', { assignmentId: work.Eva, date: LAST, minutes: 60, label: 'Design', note: 'x' });
    await submit(eva);
    await review('Eva');
    await chips().click();
    const sent = [];
    const count = (req) => req.method() === 'PATCH' && sent.push(req.postData());
    page.on('request', count);

    const time = cell(rows(), 'time');
    await time.fill('soon');
    await page.keyboard.press('Enter');
    await page.getByText('Write the time as').first().waitFor();
    await time.fill('9→');
    await page.keyboard.press('Enter');
    await until(async () => (await time.inputValue()) === '1h');
    expect(await time.inputValue(), 'what was not a time does not stay').toBe('1h');
    await time.fill('60m');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    expect(sent, 'the same time in other words is no correction').toEqual([]);
    expect(await rows().getByText('edited').count()).toBe(0);

    await time.fill('9-10:30');
    await page.keyboard.press('Enter');
    await eventually(
      () => entriesOf('Eva'),
      ([e]) => e.start === '09:00:00' && e.minutes === 90,
      'the time',
    );
    await rows().getByText('edited').waitFor();
    await cell(rows(), 'note').fill('');
    await page.keyboard.press('Tab');
    await eventually(
      () => entriesOf('Eva'),
      ([e]) => e.note === '',
      'an emptied note',
    );
    await cell(rows(), 'task').fill('Drawing');
    await page.keyboard.press('Enter');
    await eventually(
      () => entriesOf('Eva'),
      ([e]) => e.label === 'Drawing',
      'the task',
    );
    await button(rows(), 'billable').click();
    await eventually(
      () => entriesOf('Eva'),
      ([e]) => e.billable === false && e.amount === 0,
      'not billable',
    );
    await panel().getByText('1.5h · 0 kr').waitFor();
    page.off('request', count);
  }, 60000);

  it('Approve waits for the field the admin was in, and does not go on when that is not saved', async () => {
    await log('Eva');
    await submit(eva);
    await review('Eva');
    await chips().click();
    const calls = [];
    await page.route('**/api/members/**/approve', (route) => (calls.push('approve'), route.continue()));
    let fail = true;
    await page.route('**/api/entries/*', async (route) => {
      if (fail) return route.fulfill({ status: 500, body: '' });
      await new Promise((ok) => setTimeout(ok, 500));
      await route.continue();
    });
    await cell(rows(), 'note').fill('Last word');
    await button(panel(), 'Approve').click();
    await page.getByText('Cannot reach the server').first().waitFor();
    await page.waitForTimeout(300);
    expect(calls).toEqual([]);
    expect(await cell(rows(), 'note').inputValue(), 'what was typed stays').toBe('Last word');

    fail = false;
    await cell(rows(), 'note').focus();
    await button(panel(), 'Approve').click();
    await page.locator('main section [data-state="approved"]').waitFor();
    expect((await entriesOf('Eva'))[0].note).toBe('Last word');
  }, 60000);

  it('billable hours without a rate say so, and cannot be approved', async () => {
    await log('Eva', { assignmentId: work.evasOps, billable: true });
    await submit(eva);
    await review('Eva');
    await chips().click();
    await rows().getByText('no rate').waitFor();
    await button(panel(), 'Approve').click();
    await page.getByText('Some billable hours have no rate on their date').first().waitFor();
    expect(await approval('Eva')).toBe(null);
  }, 60000);

  it('hours that waited for years show at once, and older ones when asked', async () => {
    await log('Eva', { date: OLD });
    await log('Eva');
    await review('Eva');
    const month = page.getByText(MK.fmtMonth(OLD.slice(0, 7)), { exact: true });
    expect(await month.count()).toBe(0);
    await button(page, 'Show earlier months').click();
    await button(page, 'Show earlier months').click();
    await month.waitFor();
    await submit(eva, OLD);
    await review('Eva');
    await month.waitFor();
    expect(await page.locator('main section [data-state="submitted"]').count()).toBe(1);
  }, 60000);

  it('the admin approves their own hours here, and corrects them only after a withdraw', async () => {
    await log('Ada');
    await submit(ada);
    await review('Ada');
    await chips().click();
    await panel().getByText('These are your own hours').waitFor();
    await rows().waitFor();
    expect(await rows().getByRole('textbox').count()).toBe(0);
    await button(panel(), 'Approve').click();
    await page.locator('main section [data-state="approved"]').waitFor();
  }, 60000);

  it('open hours: approved for a deactivated person, who cannot submit, and for nobody else', async () => {
    await log('Bo');
    await review('Bo');
    await chips().click();
    await cell(rows(), 'note').waitFor();
    expect(await button(panel(), 'Approve').count()).toBe(0);
    await ada('POST', `/api/members/${ids.Bo}/deactivate`);
    await review('Bo');
    await person('Bo').getByText('deactivated').waitFor();
    await chips().click();
    await button(panel(), 'Approve').click();
    await page.locator('main section [data-state="approved"]').waitFor();
    await ada('POST', `/api/members/${ids.Bo}/activate`);
    work.Bo = (await ada('POST', '/api/assignments', { memberId: ids.Bo, projectId: webId })).id;
    await ada('PUT', `/api/assignments/${work.Bo}/rates/2020-01-01`, { rate: 1000 });
  }, 60000);

  const reportRows = (who = page) => who.locator('[data-tt="report-row"]');
  const total = (who = page) => who.locator('[data-tt="report-total"]');

  it('Reports: own and team, each grouping and period, and no money for an employee', async () => {
    const today = MK.todayStr();
    await log('Ada', { date: today });
    await log('Eva', { date: today, minutes: 120 });
    await log('Eva', { date: today, minutes: 30, assignmentId: work.evasOps });
    await log('Eva', { date: OLD, minutes: 240 });
    await page.reload();
    await go('Reports');
    await reportRows().first().waitFor();
    expect(await texts(reportRows())).toEqual(['WEBWebsiteAcme111 000 kr']);

    await button(page, 'team').click();
    await eventually(
      () => texts(reportRows()),
      (all) => all.length === 2,
      'the team by project',
    );
    expect(await texts(reportRows())).toEqual(['WEBWebsiteAcme333 000 kr', 'OPSOperations0.500 kr']);
    expect(await text(total())).toBe('total3.533 000 kr');
    await button(page, 'by client').click();
    expect(await texts(reportRows())).toEqual(['Acme333 000 kr', 'no client0.500 kr']);
    await button(page, 'by person').click();
    expect(await texts(reportRows())).toEqual(['Eva2.522 000 kr', 'Ada111 000 kr']);
    await button(page, 'this month').click();
    await reportRows().first().waitFor();
    expect(await text(total())).toBe('total3.533 000 kr');
    await button(page, 'all').click();
    await eventually(
      () => text(total()),
      (sum) => sum === 'total7.577 000 kr',
      'everything',
    );

    await evasPage.reload();
    await go('Reports', evasPage);
    await reportRows(evasPage).first().waitFor();
    expect(await texts(reportRows(evasPage))).toEqual(['WEBWebsiteAcme2', 'OPSOperations0.5']);
    expect(await evasPage.locator('main').textContent()).not.toMatch(/billable|amount|kr|team/i);
    for (const name of ['Review', 'Invoice']) expect(await evasPage.locator('aside').getByText(name).count()).toBe(0);
  }, 60000);

  it('the invoice basis: approved hours to the øre, what is missing, and a copy', async () => {
    await log('Eva', { minutes: 50, label: 'Design', note: 'a | b' });
    await log('Eva', { minutes: 10 });
    await log('Eva', { minutes: 60, billable: false });
    await log('Bo', { minutes: 90 });
    await submit(eva);
    await ada('POST', `/api/members/${ids.Eva}/segments/${LAST}/approve`);
    await page.reload();
    await go('Invoice');
    const lines = page.locator('[data-tt="invoice-line"]');
    await lines.first().waitFor();
    expect(await page.locator('[data-tt="month"]').textContent(), 'the month that is over').toBe(
      MK.fmtMonth(LAST.slice(0, 7)),
    );
    const day = LAST.slice(5);
    expect(await texts(lines)).toEqual([
      `${day}EvaWEBDesigna | b0.831 000.00 kr833.33 kr`,
      `${day}EvaWEBDesign0.171 000.00 kr166.67 kr`,
    ]);
    expect(await text(page.locator('[data-tt="invoice-total"]'))).toMatch(/11 000\.00 kr$/);
    expect(await text(page.locator('[data-tt="not-approved"]'))).toContain('Bo 1.5h');

    await button(page, 'copy as markdown').click();
    await page.getByText('Copied as markdown').first().waitFor();
    const copied = (await page.evaluate(() => navigator.clipboard.readText())).split('\n').map(plain);
    expect(copied[0]).toBe(`# Invoice basis — Acme — ${MK.fmtMonth(LAST.slice(0, 7))}`);
    expect(copied[4]).toBe(`| ${LAST} | Eva | WEB | Design | a \\| b | 0.83 | 1 000.00 kr | 833.33 kr |`);
    expect(copied.at(-1)).toContain('**1 000.00 kr**');

    await button(page, 'Previous month').click();
    await page.getByText('No approved billable hours for Acme').waitFor();
    expect(await button(page, 'copy as markdown').isDisabled()).toBe(true);

    await ada('PATCH', `/api/clients/${acme}`, { archived: true });
    await page.reload();
    await go('Invoice');
    await lines.first().waitFor();
    await ada('PATCH', `/api/clients/${acme}`, { archived: false });
  }, 60000);

  it('the project page: own hours, older ones only in the total, and money for an admin only', async () => {
    await log('Ada', { note: 'Mine' });
    await log('Ada', { date: OLD, minutes: 120 });
    await log('Eva', { note: 'Hers' });
    await page.reload();
    await go('Website');
    const list = (who) => who.locator('[data-tt="project-row"]');
    const totals = (who) => who.locator('[data-tt="project-totals"]');
    await list(page).first().waitFor();
    expect(await list(page).count()).toBe(1);
    expect(await text(list(page))).toBe(LAST.slice(5) + '1hDesignMine$1');
    await totals(page).getByText('3 000 kr').waitFor();
    expect(await text(totals(page))).toBe('Acme3h total3 000 kr');
    await page.getByText('Older hours are not listed here').waitFor();

    await evasPage.reload();
    await go('Website', evasPage);
    await list(evasPage).first().waitFor();
    expect(await text(list(evasPage))).toBe(LAST.slice(5) + '1hDesignHers1');
    await totals(evasPage).getByText('1h total').waitFor();
    expect(await text(totals(evasPage))).toBe('Acme1h total');
    await go('Operations', evasPage);
    await evasPage.getByText('You have no hours on this project yet.').waitFor();
  }, 60000);
});
