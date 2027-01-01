import React from 'react';
import { useQuery } from '@tanstack/react-query';
import MK from './i18n';
import { entryRow, entryTime, isRunning, minutesOf, startOf } from './rows';
import type { OwnRows, Patch, Row, Time } from './rows';
import { useSave } from './save';
import {
  createEntry,
  deleteEntry,
  discardTimer,
  editEntry,
  editTimer,
  projectsQuery,
  queries,
  sheetQuery,
  startTimer,
  stopTimer,
  submitSegment,
  templatesQuery,
  withdrawSegment,
} from './server';
import type { Segment } from './server';
import { toast } from './toast';

const DAY_MS = 24 * 60 * 60_000;

/** A row that has a project goes to the server for the first time. */
async function create(own: OwnRows, row: Row) {
  const { key, date, label, note } = row;
  const assignmentId = row.assignmentId!;
  if (isRunning(row)) {
    const timer = await startTimer({ assignmentId, label, note, startedAt: startOf(row).toISOString() });
    own.saved({ ...own.timerRow(timer), key }, timer.startedAt);
  } else {
    const entry = await createEntry({ assignmentId, date, label, note, ...entryTime(row) });
    own.saved(entryRow(entry, key), entry.id);
  }
}

/** Makes one change to a row on the server. */
async function send(own: OwnRows, row: Row, patch: Patch) {
  const { key } = row;
  const next: Row = { ...row, ...patch };
  const { label, note, assignmentId, billable } = patch;
  if (row.kind === 'draft') {
    own.sending(next);
    try {
      await create(own, next);
    } finally {
      own.notSent(key);
    }
  } else if (row.kind === 'timer' && !isRunning(next)) {
    // The person typed the whole time. Stop the timer, and then give its entry that time. The stop
    // can only take a moment that has been.
    const end = Math.min(Date.now(), startOf(row).getTime() + next.minutes! * 60_000);
    const { entryId } = await stopTimer(new Date(end).toISOString());
    own.stopped(key, entryId);
    if (entryId) own.saved(entryRow(await editEntry(entryId, entryTime(next)), key), entryId);
    else await create(own, next);
  } else if (row.kind === 'timer') {
    const startedAt = 'start' in patch ? startOf(next).toISOString() : undefined;
    const timer = await editTimer({ label, note, assignmentId, startedAt });
    own.saved({ ...own.timerRow(timer), key }, timer.startedAt);
  } else if (isRunning(next)) {
    // A time without an end, on finished hours: they run again. The timer starts first, so that
    // the hours are never gone.
    await create(own, next);
    await deleteEntry(row.id!);
  } else {
    const time = 'minutes' in patch ? entryTime(next) : {};
    const entry = await editEntry(row.id!, { label, note, assignmentId, billable, ...time });
    own.saved(entryRow(entry, key), entry.id);
  }
}

/** A person's own hours from one date to another, and the changes they can make. */
export interface Timesheet {
  /** False until the hours, the projects and the tasks are here. Before that, an empty day looks the
   *  same as a full one, and a typed task as a new one. */
  loaded: boolean;
  rows: Row[];
  segments: Segment[];
  /** Ends when the new stored value has arrived. Fails when it was not saved, and says why. */
  change: (row: Row, patch: Patch) => Promise<void>;
  /** A new row. The answer is its key. */
  add: (date: string, time: Time) => string;
  remove: (row: Row) => void;
  stop: (row: Row) => void;
  submit: (segment: Segment) => void;
  withdraw: (segment: Segment) => void;
}

export function useTimesheet(own: OwnRows, from: string, to: string): Timesheet {
  React.useSyncExternalStore(own.subscribe, () => own.version);
  const query = sheetQuery(from, to);
  const { data: sheet } = useQuery(query);
  const { data: projects } = useQuery(projectsQuery);
  const { data: templates } = useQuery(templatesQuery);
  const save = useSave((change: () => Promise<unknown>) => change());
  const latest = () => queries.getQueryData(query.queryKey);

  // The toast has told the person already.
  const quietly = (done: Promise<unknown>) => void done.catch(() => {});

  const change = (row: Row, patch: Patch) =>
    own.inOrder(row.key, async () => {
      const now = own.current(row.key, latest()) ?? row;
      if (now.kind === 'draft' && !patch.assignmentId) return own.saveDraft({ ...now, ...patch });
      await save.mutateAsync(() => send(own, now, patch));
      own.settle(latest());
    });

  const rows = sheet ? own.rows(sheet, from, to) : [];
  return {
    loaded: !!(sheet && projects && templates),
    rows,
    segments: sheet?.segments ?? [],
    change,
    add: (date, time) => {
      const draft: Row = { ...time, key: crypto.randomUUID(), kind: 'draft', date, label: '', note: '' };
      own.saveDraft(draft);
      // Continue the day's last hours. An id tells when its entry was made.
      const [last] = rows.filter((row) => row.date === date && row.id).sort((a, b) => (a.id! < b.id! ? 1 : -1));
      const project = projects?.find(({ assignmentId, archived }) => assignmentId === last?.assignmentId && !archived);
      if (last && project)
        quietly(change(draft, { label: last.label, assignmentId: last.assignmentId, projectCode: last.projectCode }));
      return draft.key;
    },
    remove: (row) =>
      quietly(
        own.inOrder(row.key, async () => {
          const now = own.current(row.key, latest());
          if (!now) return; // Asked twice.
          if (now.kind === 'draft') own.removeDraft(now.key);
          else
            await save.mutateAsync(async () => {
              await (now.kind === 'timer' ? discardTimer() : deleteEntry(now.id!));
              own.drop(now.key);
            });
          toast(MK.t('Entry removed'));
        }),
      ),
    stop: (row) =>
      quietly(
        own.inOrder(row.key, async () => {
          const now = own.current(row.key, latest()) ?? row;
          if (!isRunning(now)) return; // Asked twice.
          let minutes = minutesOf(now);
          if (now.kind === 'draft') {
            if (minutes * 60_000 > DAY_MS)
              return toast(MK.t('The timer has run for more than 24 hours. Give the time it should have stopped'));
            if (minutes > 0) own.saveDraft({ ...now, end: (now.start! + minutes) % 1440, minutes });
            else own.removeDraft(now.key);
          } else
            await save.mutateAsync(async () => {
              const stopped = await stopTimer();
              minutes = stopped.minutes;
              own.stopped(now.key, stopped.entryId);
            });
          toast(MK.t(minutes > 0 ? 'Timer stopped' : 'Less than a minute: nothing was saved'));
        }),
      ),
    submit: ({ start, end }) =>
      quietly(
        (async () => {
          await own.idle();
          if (own.drafts.some(({ date }) => date >= start && date <= end))
            return toast(MK.t('Some rows have no project and are not saved. Give them one or delete them first'));
          await save.mutateAsync(() => submitSegment(start));
          toast(MK.t('Hours submitted'));
        })(),
      ),
    withdraw: ({ start }) =>
      quietly(save.mutateAsync(() => withdrawSegment(start)).then(() => toast(MK.t('Open for changes again')))),
  };
}

/** Draws the component again every 15 seconds, for the minutes of a running row. */
export function useTick() {
  const [, tick] = React.useState(0);
  React.useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(timer);
  }, []);
}

export const sumMinutes = (rows: Row[]) => rows.reduce((sum, row) => sum + minutesOf(row), 0);

/** The state of a day's segment. */
export const segmentOf = (segments: Segment[], date: string) =>
  segments.find(({ start, end }) => date >= start && date <= end);
