// Bob 2.3's Tooltip (SB-038) on Makron's icon buttons, at the BROWSER rung: a tooltip shows on
// hover and on keyboard focus, in a portal, so only a real page shows it.
//
// - Hover: Settings' Archive button shows "Archive" after the toolbar delay. While it shows, the
//   button's aria-describedby names the tooltip. Moving away hides it.
// - Keyboard: Tab onto Week's Next week button shows "Next week" at once. Escape hides it.
// - The grid's delete button, out of the tab order, shows "Delete entry" on hover.
// - No element on Settings, Week or the grid has a native title: the Tooltip replaced each one.
//   tests/tooltips.test.js holds the source rule and the two markers it keeps.
//
// ## Verified red-green: 2026-12-04
//   - the Tooltip around ClientsSection's Archive button removed: the hover case fails
//     ('hover shows "Archive"').
//   - `title={TT.t('Archive')}` put back on that button, inside its Tooltip: the hover case fails
//     ('no native title on Settings' lists button "Archive").
//   - WeekView's Next week button taken out of its Tooltip: the keyboard case fails.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startApp, stopApp, until } from './harness.js';

/** The text of every tooltip on the page. Bob draws it in a portal with role="tooltip". */
const tooltips = (page) => page.locator('[role="tooltip"]').allTextContents();
/** Elements with a native title, by tag and text, so a failure names them. */
const titled = (page) =>
  page
    .locator('[title]')
    .evaluateAll((els) => els.map((el) => `${el.tagName.toLowerCase()} "${el.getAttribute('title')}"`));

describe('Bob Tooltip on icon buttons', () => {
  /** @type {Awaited<ReturnType<typeof startApp>> | null} */
  let app = null;
  beforeAll(async () => {
    app = await startApp();
  }, 120000);
  afterAll(async () => {
    await stopApp(app);
  });

  it('hover on Archive shows its tooltip, names it in aria-describedby, and leaving hides it', async () => {
    const { page } = app;
    const archive = page.getByRole('button', { name: 'Archive', exact: true }).first();
    await archive.hover();
    const shown = await until(async () => (await tooltips(page)).includes('Archive'), { timeout: 3000, step: 50 });
    expect(shown, 'hover shows "Archive"').toBe(true);
    const id = await page.locator('[role="tooltip"]').getAttribute('id');
    expect((await archive.getAttribute('aria-describedby'))?.split(' ')).toContain(id);
    await page.mouse.move(0, 0);
    expect(await until(async () => (await tooltips(page)).length === 0, { timeout: 2000 }), 'leaving hides it').toBe(
      true,
    );
    expect(await titled(page), 'no native title on Settings').toEqual([]);
  }, 120000);

  it('Tab onto Next week shows its tooltip at once, and Escape hides it', async () => {
    const { page } = app;
    await page.locator('aside').getByText('This week', { exact: true }).click();
    const prev = page.getByRole('button', { name: 'Previous week' });
    await prev.waitFor({ timeout: 15000 });
    await prev.focus();
    await page.keyboard.press('Tab');
    const next = page.getByRole('button', { name: 'Next week' });
    expect(await next.evaluate((el) => el === document.activeElement), 'Tab lands on Next week').toBe(true);
    expect(await until(async () => (await tooltips(page)).includes('Next week'), { timeout: 300, step: 25 })).toBe(
      true,
    );
    await page.keyboard.press('Escape');
    expect(await until(async () => (await tooltips(page)).length === 0, { timeout: 2000 }), 'Escape hides it').toBe(
      true,
    );
    expect(await titled(page), 'no native title on Week').toEqual([]);
    expect(app.pageErrors).toEqual([]);
  }, 120000);

  it("the grid's delete button shows its tooltip on hover", async () => {
    const { page } = app;
    // The demo seed always has rows in the previous week, whatever weekday the test runs on.
    const heading = page.locator('h1').first();
    const thisWeek = await heading.textContent();
    await page.getByRole('button', { name: 'Previous week' }).click();
    expect(await until(async () => (await heading.textContent()) !== thisWeek, { timeout: 5000 })).toBe(true);
    const row = page.locator('[data-tt="entry-row"]').first();
    await row.waitFor({ timeout: 15000 });
    await row.hover();
    await row.locator('button[aria-label="Delete entry"]').hover();
    expect(
      await until(async () => (await tooltips(page)).includes('Delete entry'), { timeout: 3000, step: 50 }),
      'hover shows "Delete entry"',
    ).toBe(true);
    expect(await titled(page), 'no native title on the grid').toEqual([]);
    expect(app.pageErrors).toEqual([]);
  }, 120000);
});
