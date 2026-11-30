// Bob 2.2's icons and status shapes (DD-042), at the BROWSER rung: an icon is a thing on a screen.
//
// - Every sidebar NavRow has its 16px outline icon. A project row's icon is drawn in the project's
//   colour; the other rows' icons take the label's colour.
// - The icon buttons hold a Lucide icon and no text glyph.
// - Each Week segment chip has one drawn status shape, and committing turns the open ring into the
//   committed ring.
//
// ## Verified red-green: 2026-12-01
//   - `icon={Settings}` removed from Sidebar.tsx: 'every nav row has an icon' fails (Settings).
//   - the Week chip's StatusDot changed back to `state="outline"`: 'one shape per chip' fails.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startApp, stopApp, until } from './harness.js';

describe('icons and status shapes', () => {
  /** @type {Awaited<ReturnType<typeof startApp>> | null} */
  let app = null;
  beforeAll(async () => {
    app = await startApp();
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
          colour: svg?.style.color || '',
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
    // The project rows sit in the second nav. Their icons carry the project colour, inline.
    const projectColours = await app.page
      .locator('aside nav')
      .nth(1)
      .locator('.nav-row-icon > svg')
      .evaluateAll((els) => els.map((el) => el.style.color));
    expect(projectColours.length).toBeGreaterThan(0);
    for (const c of projectColours) expect(c, 'a project icon takes its colour').toMatch(/^var\(--[a-z]+-\d+\)$/);
    expect(app.pageErrors).toEqual([]);
  }, 120000);

  it('icon buttons hold an icon and no text glyph', async () => {
    // startApp leaves the page on Settings, where the archive and delete buttons are.
    for (const name of ['Archive', 'Delete task', 'Delete user']) {
      const buttons = app.page.getByRole('button', { name, exact: true });
      if (!(await buttons.count())) continue;
      const b = buttons.first();
      expect(await b.locator('svg.icon').count(), `${name} has an icon`).toBe(1);
      expect((await b.textContent()).trim(), `${name} has no glyph`).toBe('');
    }
    expect(await app.page.getByRole('button', { name: 'Archive', exact: true }).count()).toBeGreaterThan(0);
  }, 120000);

  it('one shape per Week chip, and commit turns the open ring into the committed ring', async () => {
    const { page } = app;
    await page.locator('text=This week').first().click();
    await page.locator('h1:has-text("Week")').waitFor({ timeout: 15000 });
    await page.getByRole('button', { name: 'Previous week' }).waitFor({ timeout: 15000 });
    for (const name of ['Previous week', 'Next week']) {
      expect(await page.getByRole('button', { name }).locator('svg.icon').count(), name).toBe(1);
    }
    const chips = page.locator('[data-tt="week-seg-row"] > div');
    const shapes = () =>
      chips.evaluateAll((els) =>
        els.map((el) => {
          const s = el.querySelectorAll('svg.status-shape');
          return {
            count: s.length,
            cls: s[0]?.getAttribute('class') || '',
            progress: s[0]?.getAttribute('data-progress'),
            committed: el.getAttribute('data-committed'),
          };
        }),
      );
    const before = await shapes();
    expect(before.length).toBeGreaterThan(0);
    for (const s of before) {
      expect(s.count, 'one shape per chip').toBe(1);
      expect(s.committed).toBe('false');
      expect(s.cls).toContain('status-shape-ring');
      expect(s.progress).toBe('0');
    }
    await chips.first().getByRole('button', { name: 'commit' }).click();
    const moved = await until(async () => (await shapes())[0].committed === 'true', { timeout: 5000 });
    expect(moved, 'the first chip committed').toBe(true);
    const after = (await shapes())[0];
    expect(after.cls).toContain('status-shape-ring');
    expect(after.progress).toBe('0.75');
    expect(app.pageErrors).toEqual([]);
  }, 120000);
});
