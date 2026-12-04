// Bob 2.3's Tooltip (SB-038) replaces the native `title` hover text on Makron's controls.
//
// - No element in the client sets a native `title`, except the two "edited by admin" markers. They
//   are text, not controls, and Bob's Tooltip needs a focusable child. A `title` prop on Modal and
//   TopBar is their heading, not the HTML attribute, so those two components may take one. The
//   attribute counts in every spelling: either quote, a space around `=`.
// - No other code can hand an element a title: a `title` property or shorthand, a spread of one,
//   `.title =` or `setAttribute('title')`. The few `title` properties that are not the attribute
//   (TopBar's heading prop, a toast's heading) are listed by line.
// - Every IconButton sits directly inside an open Tooltip: an icon-only button names its action on
//   hover. A self-closed `<Tooltip />` next to it does not count, and IconButton is never renamed
//   on import, so the scan sees every one.
//
// A text scan cannot follow a title through a variable (`const p = { title }` spread later).
// tests-browser/tooltips.test.js checks the DOM of every view for that.
//
// ## Verified red-green: 2026-12-04
//   - `title={TT.t('Archive')}` put back on ClientsSection's IconButton: the title case fails with
//     that file and attribute; the Tooltip case still passes.
//   - the Tooltip around WeekView's Next week button removed: the IconButton case fails with that file.
//   - `title='Archive'`, `title = {TT.t('Archive')}` and `{...{ title: TT.t('Archive') }}` on that
//     IconButton: each fails a title case. The first version of this file passed all three.
//   - Archive's Tooltip made self-closing, its IconButton beside it: the IconButton case fails.
//   - `IconButton as IB` in ClientsSection's import: the IconButton case fails.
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
    return /\.(tsx?|jsx?)$/.test(entry.name) ? [path] : [];
  });

/** The file without its comments, so a comment may say `title=`. Line breaks stay. */
const code = (text) =>
  text.replace(/\{\/\*[\s\S]*?\*\/\}|\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, '')).replace(/^\s*\/\/.*$/gm, '');

const sources = files(SRC).map((path) => ({ path: relative(ROOT, path), text: code(readFileSync(path, 'utf8')) }));

/** The attribute's value from `start`: a quoted string, or a `{…}` expression with its braces balanced. */
const valueAt = (text, start) => {
  const open = text[start];
  if (open !== '{') return text.slice(start, text.indexOf(open, start + 1) + 1);
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(start, i + 1);
  }
  return text.slice(start);
};
/** The line around `index`, trimmed. */
const lineOf = (text, index) => text.slice(text.lastIndexOf('\n', index) + 1, text.indexOf('\n', index)).trim();

/** Components whose `title` prop is a heading, not the HTML attribute. */
const TITLE_PROP = new Set(['Modal', 'TopBar']);
/** The native titles kept on purpose: file, element and the attribute as written. */
const KEPT = [
  "client/src/components/grid/EntryRow.tsx: span title={TT.t('edited by admin')}",
  "client/src/components/views/ReviewView.tsx: span title={TT.t('edited by admin')}",
];
/** `title` properties that never reach an element's attribute: file and line. */
const NOT_THE_ATTRIBUTE = [
  // TopBar's heading prop: its type and its parameter.
  'client/src/components/TopBar.tsx: title: string;',
  'client/src/components/TopBar.tsx: export function TopBar({ title, running, runningCode, todayMin, ui }: TopBarProps) {',
  // Bob's toast takes a title as its heading.
  'client/src/toast.ts: toastManager.add({ title: msg });',
];

describe('Bob Tooltip in place of native title', () => {
  it('reads the files that had a title', () => {
    for (const name of ['UsersSection.tsx', 'ClientsSection.tsx', 'EntryRow.tsx', 'WeekView.tsx', 'toast.ts']) {
      expect(
        sources.some((s) => s.path.endsWith(name)),
        `${name} not read`,
      ).toBe(true);
    }
  });

  it('no element sets a native title, but the two edited-by-admin markers', () => {
    const found = sources.flatMap(({ path, text }) =>
      [...text.matchAll(/(?<![\w-])title\s*=\s*(?=["'{])/g)].flatMap((m) => {
        // The element the attribute belongs to: the last tag opened before it.
        const tag = [...text.slice(0, m.index).matchAll(/<([A-Za-z][\w.]*)/g)].at(-1)?.[1];
        const value = valueAt(text, m.index + m[0].length);
        return TITLE_PROP.has(tag) ? [] : [`${path}: ${tag} title=${value}`];
      }),
    );
    expect(found).toEqual(KEPT);
  });

  it('no other code hands an element a title', () => {
    const PATTERNS = [
      /(?<![\w.-])title\s*\??:/g, // a property, or a type member
      /[{,]\s*title\s*,|,\s*title\s*\}/g, // shorthand among other properties
      /\.\.\.\s*\{[^}]*(?<![\w-])title\b/g, // a spread of an object written in place
      /\.title\s*=(?!=)/g, // the DOM property
      /setAttribute\(\s*['"`]title/g,
    ];
    const found = sources.flatMap(({ path, text }) => [
      ...new Set(PATTERNS.flatMap((re) => [...text.matchAll(re)].map((m) => `${path}: ${lineOf(text, m.index)}`))),
    ]);
    expect(found.sort()).toEqual([...NOT_THE_ATTRIBUTE].sort());
  });

  it('every IconButton sits directly inside a Tooltip', () => {
    const renamed = sources.filter(({ text }) => /\bIconButton\s+as\b/.test(text)).map(({ path }) => path);
    expect(renamed, 'IconButton renamed on import').toEqual([]);
    const bare = sources.flatMap(({ path, text }) =>
      [...text.matchAll(/<IconButton\b/g)].flatMap((m) => {
        const before = text.slice(0, m.index).trimEnd();
        // An open Tooltip tag right before it: `<Tooltip …>`, not a self-closed `<Tooltip … />`.
        return /<Tooltip\b[^<]*[^/<]>$/.test(before) ? [] : [`${path}: IconButton at ${m.index}`];
      }),
    );
    expect(sources.some(({ text }) => text.includes('<IconButton'))).toBe(true);
    expect(bare).toEqual([]);
  });
});
