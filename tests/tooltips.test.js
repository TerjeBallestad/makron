// Bob 2.3's Tooltip (SB-038) replaces the native `title` hover text on Makron's controls.
//
// - No element in the client sets a native `title`, except the two "edited by admin" markers. They
//   are text, not controls, and Bob's Tooltip needs a focusable child. A `title` prop on Modal and
//   TopBar is their heading, not the HTML attribute, so those two components may take one.
// - Every IconButton sits directly inside a Tooltip: an icon-only button names its action on hover.
//
// tests-browser/tooltips.test.js checks that the tooltips show in the page.
//
// ## Verified red-green: 2026-12-04
//   - `title={TT.t('Archive')}` put back on ClientsSection's IconButton: the title case fails with
//     that file and attribute; the Tooltip case still passes.
//   - the Tooltip around WeekView's Next week button removed: the IconButton case fails with that file.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'client', 'src');

const files = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.tsx$/.test(entry.name) ? [path] : [];
  });

/** The file without its comments, so a comment may say `title=`. */
const code = (text) => text.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

const sources = files(SRC).map((path) => ({ path: relative(ROOT, path), text: code(readFileSync(path, 'utf8')) }));

/** Components whose `title` prop is a heading, not the HTML attribute. */
const TITLE_PROP = new Set(['Modal', 'TopBar']);
/** The native titles kept on purpose: file, and the attribute as written. */
const KEPT = [
  "client/src/components/grid/EntryRow.tsx: span title={TT.t('edited by admin')}",
  "client/src/components/views/ReviewView.tsx: span title={TT.t('edited by admin')}",
];

describe('Bob Tooltip in place of native title', () => {
  it('reads the files that had a title', () => {
    for (const name of ['UsersSection.tsx', 'ClientsSection.tsx', 'EntryRow.tsx', 'WeekView.tsx']) {
      expect(
        sources.some((s) => s.path.endsWith(name)),
        `${name} not read`,
      ).toBe(true);
    }
  });

  it('no element sets a native title, but the two edited-by-admin markers', () => {
    const found = sources.flatMap(({ path, text }) =>
      [...text.matchAll(/\btitle=(\{[^}]*\}\)?\}?|"[^"]*")/g)].flatMap((m) => {
        // The element the attribute belongs to: the last tag opened before it.
        const tag = [...text.slice(0, m.index).matchAll(/<([A-Za-z][\w.]*)/g)].at(-1)?.[1];
        return TITLE_PROP.has(tag) ? [] : [`${path}: ${tag} ${m[0]}`];
      }),
    );
    expect(found).toEqual(KEPT);
  });

  it('every IconButton sits directly inside a Tooltip', () => {
    const bare = sources.flatMap(({ path, text }) =>
      [...text.matchAll(/<IconButton\b/g)].flatMap((m) => {
        const before = text.slice(0, m.index).trimEnd();
        return /<Tooltip\b[^<]*>$/.test(before) ? [] : [`${path}: IconButton at ${m.index}`];
      }),
    );
    expect(sources.some(({ text }) => text.includes('<IconButton'))).toBe(true);
    expect(bare).toEqual([]);
  });
});
