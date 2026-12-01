// Bob 2.2's icons and status shapes (DD-042), at the BROWSER rung: an icon is a thing on a screen.
//
// - Every sidebar NavRow has its 16px outline icon. A project row's icon takes the project's colour
//   class (DD-037); every other row's icon takes the label's colour.
// - The icon buttons hold a Lucide icon and no text glyph.
// - Each segment chip, in Week and in Review, has one drawn status shape: the empty ring when open,
//   the three-quarter ring when committed, the done disc when an admin approved it.
//
// The setup adds an employee with hours in the last three weeks, two segments committed and one of
// them approved, so Review has every state and Settings has a user the admin can delete.
//
// ## Verified red-green: 2026-12-01
//   - `icon={Settings}` removed from Sidebar.tsx: 'every nav row has an icon' fails (Settings).
//   - Today's Sun given `className="text-green"`: 'takes the label's colour' fails (Today).
//   - the Week chip's StatusDot changed back to `state="outline"`: 'one shape per chip' fails.
//   - segmentStatus's `locked` line removed: the locked chips in Week and Review fail.
//   - TopBar's live shape back to the 2.1 dot (`state="live"`): the running timer case fails.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startApp, stopApp, until } from './harness.js';
import TT from '../shared/core.js';

/** The shape in each segment chip that `chips` selects, one entry per chip. */
function chipShapes(page, chips) {
  return page.locator(chips).evaluateAll((els) =>
    els.map((el) => {
      const s = el.querySelectorAll('svg.status-shape');
      return {
        count: s.length,
        cls: s[0]?.getAttribute('class') || '',
        progress: s[0]?.getAttribute('data-progress'),
        committed: el.getAttribute('data-committed'),
        locked: el.getAttribute('data-locked'),
      };
    }),
  );
}

describe('icons and status shapes', () => {
  /** @type {Awaited<ReturnType<typeof startApp>> | null} */
  let app = null;
  const today = TT.todayStr();
  const thisWeek = TT.weekSegments(today);
  const lastWeek = TT.weekSegments(TT.addDays(today, -7));
  const twoAgo = TT.weekSegments(TT.addDays(today, -14));

  beforeAll(async () => {
    app = await startApp();
    const { page, browser, port } = app;
    const base = `http://localhost:${port}`;
    const created = await page.evaluate(() =>
      fetch('/api/users', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'ea@x.local', name: 'Eva Ansatt', role: 'employee', password: 'evapw123' }),
      }).then((r) => r.status),
    );
    if (created !== 200) throw new Error(`creating the employee answered ${created}`);
    const ctx = await browser.newContext();
    await ctx.request.post(base + '/api/auth/login', { data: { email: 'ea@x.local', password: 'evapw123' } });
    const entries = [0, 7, 14].map((n, i) => ({
      id: 'e' + i,
      date: TT.addDays(today, -n),
      start: 540,
      end: 660,
      durMin: null,
      project: 'FJH-NETT',
      label: 'Checkout',
      note: '',
      billable: true,
    }));
    const stamp = new Date().toISOString();
    const commits = [twoAgo.at(-1).key, lastWeek.at(-1).key].map((key) => ({ key, committedAt: stamp, snapshot: {} }));
    const put = await ctx.request.put(base + '/api/state', { data: { entries, commits } });
    await ctx.close();
    if (put.status() !== 200) throw new Error(`the employee's state answered ${put.status()}`);
    const { users } = await page.evaluate(() => fetch('/api/users').then((r) => r.json()));
    const eva = users.find((u) => u.email === 'ea@x.local');
    const approved = await page.evaluate(
      (u) => fetch(u, { method: 'POST' }).then((r) => r.status),
      `/api/users/${eva.id}/segments/${encodeURIComponent(twoAgo.at(-1).key)}/approve`,
    );
    if (approved !== 200) throw new Error(`approving the employee's segment answered ${approved}`);
    // A reload opens the app on Today: back to Settings, where the icon-button case looks.
    await page.reload();
    await page.locator('aside').getByText('Settings', { exact: true }).click();
    await page.getByRole('button', { name: 'New client', exact: true }).first().waitFor({ timeout: 15000 });
  }, 120000);
  afterAll(async () => {
    await stopApp(app);
  });

  it('every nav row has an outline icon at 16px', async () => {
    const rows = await app.page.locator('aside .nav-row').evaluateAll((els) =>
      els.map((el) => {
        const svg = el.querySelector(':scope > .nav-row-icon > svg');
        const box = svg?.getBoundingClientRect();
        return {
          label: el.querySelector('.nav-row-label')?.textContent?.trim(),
          icon: !!svg,
          size: box ? [box.width, box.height] : null,
          fill: svg?.getAttribute('fill'),
        };
      }),
    );
    // Today, This week, Reports, Invoice, Review, the demo's projects, Settings.
    expect(rows.length).toBeGreaterThan(6);
    for (const row of rows) {
      expect(row.icon, `every nav row has an icon: ${row.label}`).toBe(true);
      expect(row.size, row.label).toEqual([16, 16]);
      expect(row.fill, `${row.label}: outline only`).toBe('none');
    }
    expect(app.pageErrors).toEqual([]);
  }, 120000);

  it("a nav icon takes the label's colour, and a project icon its project colour class", async () => {
    // The sidebar has three groups: the views, the projects, and Settings at the foot.
    const icons = (group) =>
      app.page
        .locator('aside > nav, aside > div')
        .filter({ has: app.page.locator('.nav-row') })
        .nth(group)
        .locator('.nav-row')
        .evaluateAll((els) =>
          els.map((el) => {
            const svg = el.querySelector(':scope > .nav-row-icon > svg');
            return {
              label: el.querySelector('.nav-row-label')?.textContent?.trim(),
              icon: svg ? getComputedStyle(svg).color : null,
              text: getComputedStyle(el.querySelector('.nav-row-label')).color,
              cls: svg?.getAttribute('class') || '',
              inline: svg?.style.color || '',
            };
          }),
        );
    const views = [...(await icons(0)), ...(await icons(2))];
    expect(views.map((row) => row.label)).toContain('Settings');
    expect(views.length).toBeGreaterThan(5);
    for (const row of views) expect(row.icon, `${row.label} takes the label's colour`).toBe(row.text);
    const projects = await icons(1);
    expect(projects.length).toBeGreaterThan(0);
    for (const row of projects) {
      expect(row.cls, `${row.label} has its project colour class`).toMatch(/(^| )text-[a-z]+-\d+( |$)/);
      expect(row.inline, `${row.label} has no inline colour`).toBe('');
      expect(row.icon, `${row.label} is coloured`).not.toBe(row.text);
    }
  }, 120000);

  it('icon buttons hold an icon and no text glyph', async () => {
    // The page is on Settings: archive buttons, the demo's tasks, and the employee from the setup.
    for (const name of ['Archive', 'Delete task', 'Delete user']) {
      const buttons = app.page.getByRole('button', { name, exact: true });
      expect(await buttons.count(), `${name} is on the page`).toBeGreaterThan(0);
      const b = buttons.first();
      expect(await b.locator('svg.icon').count(), `${name} has an icon`).toBe(1);
      expect((await b.textContent()).trim(), `${name} has no glyph`).toBe('');
    }
    // The add buttons and Sign out: a 14px icon before a label with no "+".
    for (const name of ['New client', 'New project', 'New task', 'New user', 'Sign out']) {
      const b = app.page.getByRole('button', { name, exact: true }).first();
      expect(await b.locator('svg.icon').count(), `${name} has an icon`).toBe(1);
      expect(await b.locator('svg.icon').evaluate((el) => el.getBoundingClientRect().width), name).toBe(14);
      expect((await b.textContent()).trim(), `${name} has its label`).toBe(name);
    }
  }, 120000);

  it('Review draws each state: the empty ring, the committed ring, the done disc', async () => {
    const { page } = app;
    await page.locator('aside').getByText('Review', { exact: true }).click();
    await page.locator('main nav button', { hasText: 'Eva Ansatt' }).click();
    const chips = 'main section button[data-committed]';
    await page.locator(chips).first().waitFor({ timeout: 15000 });
    const shapes = await chipShapes(page, chips);
    for (const s of shapes) expect(s.count, 'one shape per chip').toBe(1);
    const locked = shapes.filter((s) => s.locked === 'true');
    const committed = shapes.filter((s) => s.committed === 'true' && s.locked !== 'true');
    const open = shapes.filter((s) => s.committed !== 'true');
    expect([locked.length, committed.length], 'the setup has a locked and a committed segment').toEqual([1, 1]);
    expect(open.length).toBeGreaterThan(0);
    expect(locked[0].cls).toContain('status-shape-done');
    expect(committed[0].cls).toContain('status-shape-ring');
    expect(committed[0].progress).toBe('0.75');
    for (const s of open) expect([s.cls.includes('status-shape-ring'), s.progress]).toEqual([true, '0']);
    expect(app.pageErrors).toEqual([]);
  }, 120000);

  it('one shape per Week chip: commit fills the ring, approval draws the done disc', async () => {
    const { page } = app;
    await page.locator('aside').getByText('This week', { exact: true }).click();
    await page.locator('h1:has-text("Week")').waitFor({ timeout: 15000 });
    for (const name of ['Previous week', 'Next week']) {
      expect(await page.getByRole('button', { name }).locator('svg.icon').count(), name).toBe(1);
    }
    const chips = '[data-tt="week-seg-row"] > div';
    const before = await chipShapes(page, chips);
    expect(before.length).toBe(thisWeek.length);
    for (const s of before) {
      expect(s.count, 'one shape per chip').toBe(1);
      expect(s.committed).toBe('false');
      expect(s.cls).toContain('status-shape-ring');
      expect(s.progress).toBe('0');
    }
    await page.locator(chips).first().getByRole('button', { name: 'commit' }).click();
    const moved = await until(async () => (await chipShapes(page, chips))[0].committed === 'true', { timeout: 5000 });
    expect(moved, 'the first chip committed').toBe(true);
    const after = (await chipShapes(page, chips))[0];
    expect(after.cls).toContain('status-shape-ring');
    expect(after.progress).toBe('0.75');

    // The admin approves the admin's own segment through the API, as Review does for another user.
    // The commit is saved to the server first.
    const me = (await page.evaluate(() => fetch('/api/me').then((r) => r.json()))).user;
    const url = `/api/users/${me.id}/segments/${encodeURIComponent(thisWeek[0].key)}/approve`;
    const approve = () => page.evaluate((u) => fetch(u, { method: 'POST' }).then((r) => r.status), url);
    expect(await until(async () => (await approve()) === 200, { timeout: 5000 }), 'the approval').toBe(true);
    await page.reload();
    await page.locator('aside').getByText('This week', { exact: true }).click();
    await page.locator(chips).first().waitFor({ timeout: 15000 });
    const locked = (await chipShapes(page, chips))[0];
    expect(locked.locked).toBe('true');
    expect(locked.cls).toContain('status-shape-done');
    expect(app.pageErrors).toEqual([]);
  }, 120000);

  it("a running timer is Bob's live shape in the sidebar, the top bar and its grid row", async () => {
    const { page } = app;
    await page.locator('aside').getByText('Today', { exact: true }).click();
    const add = page.locator('main input[placeholder="+ add"], main input[placeholder="12:00-13:00 · 5h…"]').first();
    await add.click();
    await add.fill('08:00→');
    await add.press('Enter');
    const live = (where) => page.locator(`${where} svg.status-shape-live`).count();
    expect(await until(async () => (await live('aside .nav-row')) === 1, { timeout: 5000 }), 'the sidebar').toBe(true);
    expect(await live('header'), 'the top bar').toBe(1);
    expect(await live('[data-tt="entry-row"]'), 'the grid row').toBe(1);
    expect(await page.locator('.status-dot-live').count(), 'no 2.1 live dot is left').toBe(0);
    // In the sidebar it holds Today's icon slot, which does not clip it.
    const slot = await page
      .locator('aside .nav-row svg.status-shape-live')
      .evaluate((el) => [el.closest('.nav-row-icon') !== null, el.closest('.nav-row-label') === null]);
    expect(slot).toEqual([true, true]);
    expect(app.pageErrors).toEqual([]);
  }, 120000);
});
