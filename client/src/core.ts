// Time, dates, numbers and project codes, with no language and no browser. i18n.ts adds the
// language, and the screens import that.

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Minutes after midnight as a clock time: 570 is 09:30. */
export const fmtT = (min: number): string => {
  min = ((min % 1440) + 1440) % 1440;
  return pad2(Math.floor(min / 60)) + ':' + pad2(min % 60);
};
export const fmtDur = (min: number): string => {
  min = Math.round(min);
  const h = Math.floor(min / 60),
    m = min % 60;
  return h && m ? h + 'h' + m + 'm' : h ? h + 'h' : m + 'm';
};
export const fmtHours = (min: number): string => String(Math.round((min / 60) * 100) / 100);
/** Kroner, with a thin space between the thousands. Makron has no other currency (DD-054). */
export const fmtMoney = (n: number): string =>
  Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '\u2009') + ' kr';

// The time cell

export type ParsedTime =
  | { kind: 'range'; start: number; end: number }
  | { kind: 'running'; start: number }
  | { kind: 'duration'; min: number };

/** "9", "09", "9:30" or "0930" as minutes after midnight. */
function clock(s: string): number | null {
  const match = /^(\d{1,2}):?(\d{2})?$/.exec(s.trim());
  if (!match) return null;
  const h = +match[1],
    mm = match[2] ? +match[2] : 0;
  if (h > 24 || mm > 59 || (h === 24 && mm > 0)) return null;
  return h * 60 + mm;
}

/** What somebody typed in a time cell, or null when it is no time. */
export const parseTimeCell = (raw: string): ParsedTime | null => {
  let s = String(raw).trim().toLowerCase().replace(/→|->/g, '>').replace(/–/g, '-').replace(/,/g, '.');
  if (!s) return null;
  let match = /^([\d:]{1,5})\s*[->]$/.exec(s); // running: "12:30>", "12:30-"
  if (match) {
    const start = clock(match[1]);
    if (start != null) return { kind: 'running', start };
  }
  match = /^([\d:]{1,5})\s*(?:>|-|\bto\b)\s*([\d:]{1,5})$/.exec(s);
  if (match) {
    const a = clock(match[1]),
      b = clock(match[2]);
    if (a != null && b != null) return { kind: 'range', start: a, end: b };
  }
  match = /^(?:(\d+(?:\.\d+)?)\s*(?:hrs?|h|t))?\s*(?:(\d+)\s*(?:mins?|m))?$/.exec(s);
  if (match && (match[1] || match[2])) {
    const min = Math.round((match[1] ? +match[1] * 60 : 0) + (match[2] ? +match[2] : 0));
    if (min > 0) return { kind: 'duration', min };
  }
  return null;
};

// Dates. A day is a YYYY-MM-DD string, in the browser's own time zone.

export const dateStr = (d: Date): string => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
export const todayStr = (): string => dateStr(new Date());
export const parseDate = (s: string): Date => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (s: string, n: number): string => {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return dateStr(d);
};
export const isoWeek = (s: string): { week: number; year: number } => {
  const d = parseDate(s);
  const dt = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = (dt.getUTCDay() + 6) % 7;
  dt.setUTCDate(dt.getUTCDate() - day + 3);
  const y = dt.getUTCFullYear();
  const jan4 = new Date(Date.UTC(y, 0, 4));
  const jd = (jan4.getUTCDay() + 6) % 7;
  jan4.setUTCDate(jan4.getUTCDate() - jd + 3);
  return { week: 1 + Math.round((dt.getTime() - jan4.getTime()) / 604800000), year: y };
};
/** Monday to Sunday of the week with this day in it. */
export const weekDates = (anchor: string): string[] => {
  const monday = addDays(anchor, -((parseDate(anchor).getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
};

// Project codes

// The letters that NFD does not split into a base letter and a mark. Without this they would be
// dropped, and Bærum Bygg would become BRUM-BYGG (SB-088).
const TRANSLITERATE: Record<string, string> = {
  æ: 'ae',
  ø: 'o',
  ð: 'd',
  þ: 'th',
  ß: 'ss',
  Æ: 'AE',
  Ø: 'O',
  Ð: 'D',
  Þ: 'TH',
};

/** The code suggested for a new project. Two words or more give four letters of the first two
 *  (FJEL-NETT), one word gives its first eight. A hyphen separates words as a space does (SB-110). */
export const projectCode = (name: string): string => {
  const words = name
    .replace(/[æøðþßÆØÐÞ]/g, (ch) => TRANSLITERATE[ch])
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/-/g, ' ')
    .replace(/[^A-Z0-9 ]/g, '')
    .trim()
    .split(/\s+/);
  const code =
    words.length > 1
      ? words
          .slice(0, 2)
          .map((word) => word.slice(0, 4))
          .join('-')
      : words[0].slice(0, 8);
  return code || 'PROJ';
};
