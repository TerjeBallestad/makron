// The rows of the time grid. A row is an entry or the running timer, both on the server, or a draft:
// a row without a project, which the server does not take, so it lives in this browser (DD-054).
import MK from './i18n';
import type { Entry, EntryTime, Sheet, Timer } from './server';

/** Minutes after midnight for the clock times. `minutes` is null while the row runs. */
export interface Time {
  start: number | null;
  end: number | null;
  minutes: number | null;
}

export interface Row extends Time {
  /** Stays the same when a draft becomes a timer or an entry, so the person can type on. */
  key: string;
  kind: 'entry' | 'timer' | 'draft';
  /** The entry's id. */
  id?: string;
  date: string;
  label: string;
  note: string;
  assignmentId?: string;
  projectId?: string;
  projectCode?: string;
  editedByAdmin?: boolean;
  /** Admins only, on entries. */
  billable?: boolean;
  amount?: number;
}

/** What the person changed. A new time replaces all three parts of the old one. */
export type Patch = Partial<Time & Pick<Row, 'label' | 'note' | 'assignmentId' | 'projectCode' | 'billable'>>;

const DAY = 1440;

/** The typed time, or null when it is not one the server takes. */
export function parseTime(text: string): Time | null {
  const parsed = MK.parseTimeCell(text);
  if (!parsed) return null;
  if (parsed.kind === 'duration') return parsed.min <= DAY ? { start: null, end: null, minutes: parsed.min } : null;
  const start = parsed.start % DAY;
  if (parsed.kind === 'running') return { start, end: null, minutes: null };
  const end = parsed.end % DAY;
  // An end before the start is the next day.
  return end === start ? null : { start, end, minutes: (end - start + DAY) % DAY };
}

export const formatTime = ({ start, end, minutes }: Time): string =>
  start === null ? MK.fmtDur(minutes ?? 0) : MK.fmtT(start) + '→' + (end === null ? '' : MK.fmtT(end));

export const isRunning = (row: Row) => row.minutes === null;

/** The moment a row starts, by this computer's clock. */
export function startOf(row: Row): Date {
  const start = MK.parseDate(row.date);
  start.setHours(0, row.start ?? 0);
  return start;
}

/** The row's minutes, until now when it runs. */
export const minutesOf = (row: Row, now = Date.now()): number =>
  row.minutes ?? Math.max(0, Math.floor((now - startOf(row).getTime()) / 60_000));

const clock = (time: string | null) => {
  if (time === null) return null;
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

/** A finished time as the server takes it: clock times, or else minutes. */
export const entryTime = ({ start, end, minutes }: Time): EntryTime =>
  start === null || end === null ? { minutes } : { start: MK.fmtT(start) + ':00', end: MK.fmtT(end) + ':00' };

export const entryRow = (entry: Entry, key: string): Row => ({
  key,
  kind: 'entry',
  id: entry.id,
  date: entry.date,
  start: clock(entry.start),
  end: clock(entry.end),
  minutes: entry.minutes,
  label: entry.label,
  note: entry.note,
  assignmentId: entry.assignmentId,
  projectId: entry.projectId,
  projectCode: entry.projectCode,
  editedByAdmin: entry.editedByAdmin,
  billable: entry.billable ?? undefined,
  amount: entry.amount ?? undefined,
});

export const timerRow = (timer: Timer, key: string): Row => {
  const started = new Date(timer.startedAt);
  return {
    key,
    kind: 'timer',
    date: MK.dateStr(started),
    start: started.getHours() * 60 + started.getMinutes(),
    end: null,
    minutes: null,
    label: timer.label,
    note: timer.note,
    assignmentId: timer.assignmentId,
    projectCode: timer.projectCode,
  };
};

// The server's order, by start time and with durations last, so that a draft does not move when it
// is saved.
const byTime = (a: Row, b: Row) => {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  return (a.start ?? DAY) - (b.start ?? DAY);
};

/**
 * One person's rows in one company, as this browser knows them: the drafts, and what each row was
 * before the server took it.
 */
export class OwnRows {
  /** Counts the changes, for React. */
  version = 0;
  private listeners = new Set<() => void>();
  /** An entry's id, or a timer's start, to the key its row already had. */
  private keys = new Map<string, string>();
  /** Rows that were sent or answered, until the loaded sheet has them. */
  private sent = new Map<string, Row>();
  private queue = new Map<string, Promise<unknown>>();

  constructor(
    private storageKey: string,
    private companyId: string,
  ) {}

  subscribe = (listener: () => void) => {
    // Another tab changed the drafts.
    const onStorage = (event: StorageEvent) => event.key === this.storageKey && this.changed();
    window.addEventListener('storage', onStorage);
    this.listeners.add(listener);
    return () => {
      window.removeEventListener('storage', onStorage);
      this.listeners.delete(listener);
    };
  };

  private changed() {
    this.version++;
    for (const listener of this.listeners) listener();
  }

  /** Always read from the storage, because another tab can have written. */
  get drafts(): Row[] {
    try {
      return JSON.parse(localStorage.getItem(this.storageKey) ?? '[]') as Row[];
    } catch {
      return [];
    }
  }

  private store(drafts: Row[]) {
    localStorage.setItem(this.storageKey, JSON.stringify(drafts));
    this.changed();
  }

  saveDraft(draft: Row) {
    const drafts = this.drafts;
    const known = drafts.some(({ key }) => key === draft.key);
    this.store(known ? drafts.map((old) => (old.key === draft.key ? draft : old)) : [...drafts, draft]);
  }

  /** The timer's row, also when it runs in another company. */
  timerRow = (timer: Timer) => timerRow(timer, this.keys.get(timer.startedAt) ?? timer.startedAt);

  private loaded(sheet: Sheet): Row[] {
    const rows = sheet.entries.map((entry) => entryRow(entry, this.keys.get(entry.id) ?? entry.id));
    if (sheet.timer?.companyId === this.companyId) rows.push(this.timerRow(sheet.timer));
    return rows;
  }

  rows(sheet: Sheet, from: string, to: string): Row[] {
    const rows = this.loaded(sheet);
    for (const row of [...this.sent.values(), ...this.drafts])
      if (!rows.some(({ key }) => key === row.key)) rows.push(row);
    return rows.filter(({ date }) => date >= from && date <= to).sort(byTime);
  }

  /** The row as it is now: what the screen showed can be older than the last answer. */
  current(key: string, sheet: Sheet | undefined): Row | undefined {
    return [...this.sent.values(), ...(sheet ? this.loaded(sheet) : []), ...this.drafts].find((row) => row.key === key);
  }

  /** Shows a draft as saved while it is on its way. */
  sending(draft: Row) {
    this.sent.set(draft.key, draft);
    this.changed();
  }

  /** It was refused, or did not arrive: the draft shows again. */
  notSent(key: string) {
    if (this.sent.get(key)?.kind === 'draft') this.drop(key);
  }

  /** The server has the row now, so it is no draft. */
  saved(row: Row, serverKey: string) {
    this.keys.set(serverKey, row.key);
    this.sent.set(row.key, row);
    this.removeDraft(row.key);
  }

  /** The timer became this entry. */
  stopped(key: string, entryId: string | null) {
    if (entryId) this.keys.set(entryId, key);
    this.drop(key);
  }

  drop(key: string) {
    this.sent.delete(key);
    this.changed();
  }

  removeDraft(key: string) {
    this.store(this.drafts.filter((draft) => draft.key !== key));
  }

  /** Forgets what the loaded sheet has. */
  settle(sheet: Sheet | undefined) {
    for (const row of sheet ? this.loaded(sheet) : [])
      if (this.sent.get(row.key)?.kind === row.kind) this.sent.delete(row.key);
  }

  /** One change to a row at a time, in the order they were made. */
  inOrder<T>(key: string, change: () => Promise<T>): Promise<T> {
    const turn = (this.queue.get(key) ?? Promise.resolve()).then(change, change);
    this.queue.set(key, turn);
    return turn;
  }

  /** Ends when every change made so far has its answer. */
  idle = () => Promise.allSettled(this.queue.values());
}
