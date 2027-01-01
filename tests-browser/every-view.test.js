// What holds on every screen: Bob's text styles (DD-038), icons and status shapes (DD-042), tooltips
// in place of native titles (SB-038), and a sync line that claims only what happens (SB-134). The
// unit tests of the same names read the source, so they miss classes that clsx joins and titles that
// are spread onto an element.
process.env.TZ = 'Europe/Oslo';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import MK from '../client/src/i18n.ts';
import { apiAs, openPage, signIn, startApp, stopApp, until } from './harness.js';

const button = (scope, name) => scope.getByRole('button', { name, exact: true });
// Whole class names. A colour (text-primary) or an alignment is not a text style.
const STYLE =
  '^text-(?:micro|tiny|id|label|caption|note|figure|body|subhead|item|base|prose|heading|title|headline|display)$';
// Type classes an app does not write next to a style.
const OFF = '^(?:font-(?!mono$)[a-z][\\w-]*|leading-.+|tracking-.+)$';

/** Elements with two text styles, or a type class next to one. */
const badStyles = (page) =>
  page.locator('[class]').evaluateAll(
    (els, [style, off]) =>
      els.flatMap((el) => {
        const classes = String(el.getAttribute('class')).split(/\s+/);
        const styles = classes.filter((name) => new RegExp(style).test(name));
        const offs = classes.filter((name) => new RegExp(off).test(name));
        return styles.length > 1 || (styles.length && offs.length)
          ? [`${el.tagName} ${[...styles, ...offs].join(' ')} | ${(el.textContent ?? '').slice(0, 24)}`]
          : [];
      }),
    [STYLE, OFF],
  );
const titles = (page) =>
  page.locator('[title]').evaluateAll((els) => els.map((el) => `${el.tagName} ${el.getAttribute('title')}`));
const tooltips = (page) => page.locator('[role="tooltip"]').allTextContents();

describe('every view', () => {
  let app, page, ada;
  const errors = [];
  const today = MK.todayStr();
  const day = (weeksAgo) => MK.weekDates(MK.addDays(today, -7 * weeksAgo))[0];
  const go = (name) => page.locator('aside').getByText(name, { exact: true }).first().click();

  beforeAll(async () => {
    app = await startApp();
    ada = await apiAs(app);
    const [{ id: me }] = await ada('GET', '/api/members');
    const clientId = (await ada('POST', '/api/clients', { name: 'Acme' })).id;
    const projectId = (await ada('POST', '/api/projects', { code: 'WEB', name: 'Website', clientId })).id;
    const assignmentId = (await ada('POST', '/api/assignments', { memberId: me, projectId })).id;
    await ada('PUT', `/api/assignments/${assignmentId}/rates/2020-01-01`, { rate: 1000 });
    await ada('POST', '/api/templates', { label: 'Design', assignmentId });
    const eva = { email: 'eva@turtle.test', name: 'Eva', password: 'evas long password' };
    await ada('POST', '/api/members', { ...eva, role: 'employee' });
    const member = (await ada('GET', '/api/members')).find(({ email }) => email === eva.email).id;
    const hers = (await ada('POST', '/api/assignments', { memberId: member, projectId })).id;
    const asEva = await apiAs(app, eva);
    // An open, a submitted and an approved segment, each with hours that an admin logged.
    for (const weeks of [1, 2, 3])
      await ada('POST', '/api/entries', { assignmentId: hers, date: day(weeks), minutes: 60, label: 'Design' });
    for (const weeks of [2, 3]) await asEva('POST', `/api/segments/${day(weeks)}/submit`);
    await ada('POST', `/api/members/${member}/segments/${day(3)}/approve`);
    for (const date of [today, day(1), MK.addDays(today.slice(0, 8) + '01', -1)])
      await ada('POST', '/api/entries', { assignmentId, date, minutes: 60, label: 'Design' });

    page = await openPage(app, { timezoneId: 'Europe/Oslo' });
    page.on('pageerror', (err) => errors.push(String(err)));
    await signIn(page);
    await page.locator('aside').waitFor();
  }, 180000);
  afterAll(() => stopApp(app));

  it('has one text style on each element, and no native title but the edited-by-admin mark', async () => {
    const found = {};
    const visit = async (name, there) => {
      await page.locator(there).first().waitFor();
      await page.waitForLoadState('networkidle');
      const bad = [...(await badStyles(page)), ...(await titles(page)).filter((t) => t !== 'SPAN edited by admin')];
      if (bad.length) found[name] = bad;
    };
    await go('Today');
    await visit('Today', '[data-tt="entry-row"]');
    await go('This week');
    await visit('This week', '[data-tt="entry-row"]');
    await go('Reports');
    await visit('Reports', '[data-tt="report-row"]');
    await go('Invoice');
    await visit('Invoice', '[data-tt="invoice-total"]');
    await go('Review');
    await page.locator('main nav button', { hasText: 'Eva' }).click();
    for (const state of ['submitted', 'approved']) {
      await page.locator(`main section button[data-state="${state}"]`).click();
      await visit('Review, ' + state, '[data-tt="review-row"]');
      expect(await titles(page), 'the mark').toContain('SPAN edited by admin');
    }
    await go('Website');
    await visit('Project', '[data-tt="project-row"]');
    await go('Settings');
    await visit('Settings', 'button[aria-label="Archive"]');
    expect(found).toEqual({});
    expect(errors).toEqual([]);
  }, 60000);

  it('a segment has one shape, for its state', async () => {
    const shapes = (chips) =>
      page.locator(chips).evaluateAll((els) =>
        els.map((el) => {
          const svgs = [...el.querySelectorAll('svg.status-shape')];
          const kind = /status-shape-(\w+)/.exec(svgs[0]?.getAttribute('class') ?? '')?.[1];
          return [el.dataset.state, svgs.length, kind].join(' ');
        }),
      );
    await go('Review');
    await page.locator('main nav button', { hasText: 'Eva' }).click();
    await page.locator('main section [data-state]').first().waitFor();
    expect((await shapes('main section [data-state]')).sort()).toEqual([
      'approved 1 done',
      'open 1 ring',
      'submitted 1 ring',
    ]);
    await go('This week');
    await page.locator('main [data-state]').first().waitFor();
    for (const shape of await shapes('main [data-state]')) expect(shape).toBe('open 1 ring');
  }, 60000);

  it('a nav row has a 16px outline icon: in the label colour, or the project colour for a project', async () => {
    const rows = await page.locator('aside .nav-row').evaluateAll((els) =>
      els.map((el) => {
        const svg = el.querySelector(':scope > .nav-row-icon > svg');
        const label = el.querySelector('.nav-row-label');
        return {
          label: label.textContent.trim(),
          size: svg?.getBoundingClientRect().width,
          fill: svg?.getAttribute('fill'),
          own: !!svg && getComputedStyle(svg).color !== getComputedStyle(label).color,
        };
      }),
    );
    expect(rows.map(({ label }) => label)).toEqual([
      'Today',
      'This week',
      'Reports',
      'Invoice',
      'Review',
      'Website',
      'Settings',
    ]);
    for (const row of rows)
      expect(row).toEqual({ label: row.label, size: 16, fill: 'none', own: row.label === 'Website' });
  }, 60000);

  it('an icon button holds an icon, and names itself on hover and on keyboard focus', async () => {
    await go('Settings');
    const archive = button(page, 'Archive').first();
    await archive.waitFor();
    expect(await archive.locator('svg.icon').count()).toBe(1);
    expect((await archive.textContent()).trim()).toBe('');
    await archive.hover();
    expect(await until(async () => (await tooltips(page)).includes('Archive')), 'on hover').toBe(true);
    const id = await page.locator('[role="tooltip"]').getAttribute('id');
    expect((await archive.getAttribute('aria-describedby'))?.split(' ')).toContain(id);
    await page.mouse.move(0, 0);
    expect(await until(async () => (await tooltips(page)).length === 0), 'gone again').toBe(true);

    await go('This week');
    await button(page, 'Previous week').focus();
    await page.keyboard.press('Tab');
    expect(await until(async () => (await tooltips(page)).includes('Next week')), 'on focus').toBe(true);
    await page.keyboard.press('Escape');
    expect(await until(async () => (await tooltips(page)).length === 0), 'Escape hides it').toBe(true);
  }, 60000);

  it('the sync line reads `synced`, and claims nothing else', async () => {
    const line = page.locator('[data-tt="sync-status"]');
    await until(async () => (await line.innerText()).trim() === 'synced');
    expect((await line.innerText()).trim()).toBe('synced');
  }, 60000);
});
