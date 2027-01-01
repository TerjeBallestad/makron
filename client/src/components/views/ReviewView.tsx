// Where an admin checks, corrects and approves people's hours: the people, then one person's segments
// by month, then the entries of the open segment.
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import MK, { head } from '../../i18n';
import { StatusDot, Chip, Button } from '@terjeballestad/bob';
import { clsx } from 'clsx';
import { addMonths, firstDay, lastDay, thisMonth } from '../../months';
import { projectClass } from '../../projectColor';
import { entryRow, entryTime, formatTime, parseTime } from '../../rows';
import { messageOf, useSave } from '../../save';
import { SEGMENT_BORDER, SEGMENT_TONE, segmentRange, segmentStatus, stateOf } from '../../segmentStatus';
import {
  approveSegment,
  editEntry,
  entriesQuery,
  membersQuery,
  projectsQuery,
  releaseSegment,
  segmentsQuery,
  waitingQuery,
} from '../../server';
import type { Entry, Me, Member, Segment } from '../../server';
import { toast } from '../../toast';
import { CommitInput } from '../CommitInput';
import { BillChip } from '../grid/BillCell';
import { EditedMark } from '../grid/EntryRow';
import { code, empty, errLine, headerRow, page, pageTitle, subtle } from './page';

const RAIL_EMPTY = 'px-1.5 py-2 text-body text-muted';
// The open segment's table: one grid for the head and the rows.
const EDIT_ROW =
  'grid grid-cols-[44px_104px_minmax(140px,1fr)_minmax(120px,1fr)_40px_84px] items-center gap-2 border-b border-subtle';
// A bare input that takes the card's hover fill under the pointer, and an accent tint with focus
// (DD-039).
const EDIT_CELL =
  'w-full min-w-0 rounded-sm border border-transparent bg-transparent px-1.25 py-0.75 text-body text-primary ' +
  'outline-none hover:bg-card-hover focus:bg-accent/5';

export function ReviewView({ me }: { me: Me }) {
  const { data: members, error } = useQuery(membersQuery);
  const { data: waiting } = useQuery(waitingQuery);
  const [picked, setPicked] = React.useState<string | null>(null);
  const member = members?.find(({ id }) => id === picked);
  const waitingFor = (memberId: string) => (waiting ?? []).filter((segment) => segment.memberId === memberId);
  return (
    <div className={page}>
      <div className={clsx(headerRow, 'items-center')}>
        <h1 className={pageTitle}>{MK.t('Review')}</h1>
        <span className={subtle}>{MK.t('correct and approve submitted hours')}</span>
      </div>
      {error && <div className={errLine}>{messageOf(error)}</div>}
      <div className="flex items-start gap-4.5">
        {/* Everybody: deactivated people can have hours left to approve, and the admin's own hours
            need an approval too before they can be invoiced. */}
        <nav className="flex w-50 flex-none flex-col gap-0.5 border-r border-subtle pr-3">
          {!members && !error && <div className={RAIL_EMPTY}>{MK.t('Loading…')}</div>}
          {members?.map(({ id, name, deactivatedAt }) => {
            const count = waitingFor(id).length;
            return (
              <button
                key={id}
                className={clsx(
                  // DD-039: selection tints the fill with the accent; hover changes the fill.
                  'flex w-full cursor-pointer items-center gap-2 rounded-sm border-0 px-2 py-1.5 text-left',
                  id === picked ? 'bg-selected' : 'bg-transparent hover:bg-panel-hover',
                )}
                onClick={() => setPicked(id)}
              >
                <StatusDot state={id === picked ? 'solid' : 'outline'} color="var(--bg-accent)" size={7} />
                <span className="flex-1 truncate text-body text-secondary">{name}</span>
                {deactivatedAt && <Chip mono={true}>{MK.t('deactivated')}</Chip>}
                {count > 0 && (
                  <Chip mono={true} tone="green">
                    {count + ' ' + MK.t('waiting')}
                  </Chip>
                )}
              </button>
            );
          })}
        </nav>
        <section className="min-w-0 flex-1">
          {!member && <div className={empty}>{MK.t('Pick a person to review their hours.')}</div>}
          {member && waiting && (
            <MemberReview
              key={member.id}
              member={member}
              own={member.email === me.email}
              waiting={waitingFor(member.id).map(({ start }) => start.slice(0, 7))}
            />
          )}
        </section>
      </div>
    </div>
  );
}

interface MemberReviewProps {
  member: Member;
  /** The admin's own hours. */
  own: boolean;
  /** The months with hours that wait for an approval. */
  waiting: string[];
}

/** A person's months, twelve at a time, as the server gives them. */
function MemberReview({ member, own, waiting }: MemberReviewProps) {
  // Everything that waits shows from the start, however old or far ahead it is.
  const [last] = React.useState(() => [addMonths(thisMonth(), 1), ...waiting].sort().at(-1)!);
  const [years, setYears] = React.useState(() => {
    let count = 1;
    while (waiting.some((month) => month <= addMonths(last, -12 * count))) count++;
    return count;
  });
  const [open, setOpen] = React.useState<string | null>(null);
  return (
    <>
      <div className="mb-3.5 flex items-baseline gap-2.5">
        <span className="text-title text-primary">{member.name}</span>
        <span className={subtle}>{member.email}</span>
      </div>
      {Array.from({ length: years }, (_, year) => (
        <TwelveMonths
          key={year}
          member={member}
          own={own}
          last={addMonths(last, -12 * year)}
          open={open}
          setOpen={setOpen}
        />
      ))}
      <Button variant="ghost" size="sm" onClick={() => setYears(years + 1)}>
        {MK.t('Show earlier months')}
      </Button>
    </>
  );
}

interface TwelveMonthsProps {
  member: Member;
  own: boolean;
  last: string;
  /** The start of the open segment. */
  open: string | null;
  setOpen: (start: string | null) => void;
}

function TwelveMonths({ member, own, last, open, setOpen }: TwelveMonthsProps) {
  const first = addMonths(last, -11);
  const { data, error } = useQuery(segmentsQuery(member.id, firstDay(first), lastDay(last)));
  if (error) return <div className={errLine}>{messageOf(error)}</div>;
  if (!data) return <div className={empty}>{MK.t('Loading…')}</div>;
  const segments = data.filter((segment) => segment.minutes > 0 || stateOf(segment) !== 'open');
  const months = [...new Set(segments.map(({ start }) => start.slice(0, 7)))].reverse();
  if (!months.length)
    return <div className={empty}>{MK.t('No hours') + ' ' + MK.fmtMonth(first) + ' – ' + MK.fmtMonth(last) + '.'}</div>;
  return months.map((month) => {
    const inMonth = segments.filter(({ start }) => start.startsWith(month));
    const opened = inMonth.find(({ start }) => start === open);
    return (
      <div key={month} className="mb-4" data-tt="month">
        <div className="mb-1.75 text-body text-muted">{MK.fmtMonth(month)}</div>
        <div className="flex flex-wrap gap-2">
          {inMonth.map((segment) => {
            const state = stateOf(segment);
            return (
              <button
                key={segment.start}
                className={clsx(
                  'flex cursor-pointer items-center gap-1.5 rounded-chip border py-1 pr-2 pl-2.25',
                  SEGMENT_BORDER[state],
                  // DD-039: the open segment tints its fill with the accent; hover changes the fill.
                  segment === opened ? 'bg-selected' : 'bg-transparent hover:bg-panel-hover',
                )}
                aria-expanded={segment === opened}
                data-state={state}
                onClick={() => setOpen(segment === opened ? null : segment.start)}
              >
                <StatusDot {...segmentStatus(state)} />
                <span className="font-mono text-caption text-secondary">{segmentRange(segment)}</span>
                <Chip mono={true} tone={SEGMENT_TONE[state]}>
                  {MK.t(state)}
                </Chip>
              </button>
            );
          })}
        </div>
        {opened && <SegmentPanel key={opened.start} member={member} own={own} segment={opened} />}
      </div>
    );
  });
}

function SegmentPanel({ member, own, segment }: { member: Member; own: boolean; segment: Segment }) {
  const { data: entries, error } = useQuery(entriesQuery(segment.start, segment.end, member.id));
  const state = stateOf(segment);
  const readOnly = state === 'approved' || (own && state === 'submitted');
  // A deactivated person cannot log in to submit their last hours.
  const ready = state === 'submitted' || (state === 'open' && !!member.deactivatedAt);

  const edit = useSave(({ id, patch }: { id: string; patch: Parameters<typeof editEntry>[1] }) => editEntry(id, patch));
  const edits = React.useRef(new Set<Promise<unknown>>());
  const change = (id: string, patch: Parameters<typeof editEntry>[1]) => {
    const saving = edit.mutateAsync({ id, patch });
    edits.current.add(saving);
    const done = () => void edits.current.delete(saving);
    saving.then(done, done);
    return saving;
  };

  const approve = useSave(() => approveSegment(member.id, segment.start));
  const release = useSave(() => releaseSegment(member.id, segment.start));
  const onApprove = async () => {
    // The click also saves the field the admin was in. That comes first, and when it fails the
    // hours are not as the admin wants them.
    try {
      await Promise.all(edits.current);
    } catch {
      return;
    }
    approve.mutate(undefined, { onSuccess: () => toast(MK.t('Hours approved')) });
  };

  const amount = (entries ?? []).reduce((sum, entry) => sum + (entry.amount ?? 0), 0);
  return (
    <div className="surface-card mt-2.5 rounded-sm px-3.5 pt-3 pb-3.5 shadow-card" data-tt="segment-panel">
      <div className="mb-2.5 flex items-center gap-2.5">
        <span className="font-mono text-subhead text-primary">{segmentRange(segment)}</span>
        <span className="font-mono text-caption text-secondary">
          {MK.fmtHours(segment.minutes) + MK.t('h') + (entries ? ' · ' + MK.fmtMoney(amount) : '')}
        </span>
        <span className="ml-auto">
          {ready && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => void onApprove()}
              disabled={!entries || approve.isPending}
            >
              {MK.t('Approve')}
            </Button>
          )}
          {state === 'approved' && (
            <Button
              variant="ghost"
              size="sm"
              disabled={release.isPending}
              onClick={() => release.mutate(undefined, { onSuccess: () => toast(MK.t('Open for corrections')) })}
            >
              {MK.t('Release')}
            </Button>
          )}
        </span>
      </div>
      <div className={clsx(EDIT_ROW, 'pt-0.75 pb-1.25 text-label text-muted *:px-0.5')}>
        <span>{head('date')}</span>
        <span>{head('time')}</span>
        <span>{head('task')}</span>
        <span>{head('note')}</span>
        <span>{head('bill')}</span>
        <span className="text-right">{head('amount')}</span>
      </div>
      {error && <div className={errLine}>{messageOf(error)}</div>}
      {!entries && !error && <div className={empty}>{MK.t('Loading…')}</div>}
      {entries?.length === 0 && <div className={empty}>{MK.t('No hours')}</div>}
      {entries?.map((entry) => (
        <ReviewRow key={entry.id} entry={entry} readOnly={readOnly} change={(patch) => change(entry.id, patch)} />
      ))}
      <div className="mt-2.5 text-note text-muted">
        {MK.t(
          own && state === 'submitted'
            ? 'These are your own hours. Withdraw them under This week to change them.'
            : 'Corrections are marked “edited by admin”. Approved hours cannot change until you release them.',
        )}
      </div>
    </div>
  );
}

interface ReviewRowProps {
  entry: Entry;
  readOnly: boolean;
  change: (patch: Parameters<typeof editEntry>[1]) => Promise<unknown>;
}

function ReviewRow({ entry, readOnly, change }: ReviewRowProps) {
  const projects = useQuery(projectsQuery).data ?? [];
  const time = formatTime(entryRow(entry, entry.id));
  const text = 'truncate px-1.25 py-0.75 text-body text-secondary';
  const noRate = entry.billable && entry.rate == null;
  return (
    <div className={clsx(EDIT_ROW, 'py-0.75')} data-tt="review-row">
      <span className="font-mono text-caption text-secondary">{entry.date.slice(5)}</span>
      {readOnly ? (
        <span className={text}>{time}</span>
      ) : (
        <CommitInput
          label={MK.t('time')}
          className={EDIT_CELL}
          value={time}
          onCommit={async (typed) => {
            const next = parseTime(typed);
            // Somebody else's hours are over, so a start without an end is not a time here.
            if (!next || next.minutes === null) return toast(MK.t('Write the time as 9-10:30 or 1h30m'));
            if (formatTime(next) !== time) await change(entryTime(next));
          }}
        />
      )}
      {/* Two lines, so that the code and the mark take no width from the task. */}
      <div className="min-w-0">
        <div className="flex items-baseline gap-2 px-1.25">
          <span className={clsx(code, projectClass(projects, entry.projectId))}>{entry.projectCode}</span>
          {entry.editedByAdmin && <EditedMark />}
        </div>
        {readOnly ? (
          <div className={text}>{entry.label}</div>
        ) : (
          <CommitInput
            label={MK.t('task')}
            className={EDIT_CELL}
            value={entry.label}
            optional={true}
            onCommit={(label) => change({ label })}
          />
        )}
      </div>
      {readOnly ? (
        <span className={text}>{entry.note}</span>
      ) : (
        <CommitInput
          label={MK.t('note')}
          className={EDIT_CELL}
          value={entry.note}
          optional={true}
          onCommit={(note) => change({ note })}
        />
      )}
      {readOnly ? (
        <span>
          <BillChip billable={!!entry.billable} />
        </span>
      ) : (
        <button
          aria-label={MK.t('billable')}
          aria-pressed={!!entry.billable}
          className="cursor-pointer border-none bg-transparent p-0 text-left"
          onClick={() => void change({ billable: !entry.billable }).catch(() => {})}
        >
          <BillChip billable={!!entry.billable} />
        </button>
      )}
      <span className="text-right font-mono text-caption text-primary">
        {noRate ? <Chip tone="orange">{MK.t('no rate')}</Chip> : MK.fmtMoney(entry.amount ?? 0)}
      </span>
    </div>
  );
}
