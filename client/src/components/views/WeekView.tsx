import React from 'react';
import MK from '../../i18n';
import { StatusDot, SectionLabel, Button, IconButton, Chip, Tooltip } from '@terjeballestad/bob';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { TimeGrid } from '../grid/TimeGrid';
import { GridFooter } from '../grid/GridFooter';
import { SyntaxHint } from '../grid/SyntaxHint';
import { clsx } from 'clsx';
import { headerRow, page, pageTitle, subtle } from './page';
import { segmentStatus } from '../../segmentStatus';
import type { OwnRows } from '../../rows';
import { sumMinutes, useTick, useTimesheet } from '../../timesheet';

/** "28–31 Dec". A segment lives inside one month, and can be a single day. */
function segRange(start: string, end: string): string {
  const [first, last] = [start, end].map((date) => Number(date.slice(8)));
  const month = MK.fmtMonth(start.slice(0, 7)).split(' ')[0];
  return (first === last ? first : first + '–' + last) + ' ' + month;
}

export function WeekView({ own, admin }: { own: OwnRows; admin: boolean }) {
  useTick();
  const [offset, setOffset] = React.useState(0);
  const anchor = MK.addDays(MK.todayStr(), offset * 7);
  const days = MK.weekDates(anchor);
  const weekInfo = MK.isoWeek(days[0]);
  const today = MK.todayStr();
  const sheet = useTimesheet(own, days[0], days[6]);
  return (
    <div className={page}>
      <div className={clsx(headerRow, 'items-baseline')}>
        <h1 className={pageTitle}>{MK.t('Week') + ' ' + weekInfo.week}</h1>
        <span className={subtle}>
          {MK.fmtDayShort(days[0]) + ' → ' + MK.fmtDayShort(days[6]) + ' · ' + weekInfo.year}
        </span>
        <span className="ml-auto flex gap-1.5">
          {/* The week toolbar: icon-only arrows, so each has a tooltip. Makron has no week key. */}
          <Tooltip label={MK.t('Previous week')} delay="toolbar">
            <IconButton onClick={() => setOffset(offset - 1)} aria-label={MK.t('Previous week')} icon={ChevronLeft} />
          </Tooltip>
          {offset !== 0 && (
            <Button variant="ghost" size="sm" onClick={() => setOffset(0)}>
              {MK.t('this week')}
            </Button>
          )}
          <Tooltip label={MK.t('Next week')} delay="toolbar">
            <IconButton onClick={() => setOffset(offset + 1)} aria-label={MK.t('Next week')} icon={ChevronRight} />
          </Tooltip>
        </span>
      </div>
      {/* What a person submits is a segment: the week, or its part inside one month. */}
      <div className="-mt-1.5 mb-4.5 flex flex-wrap gap-2.5" data-tt="week-seg-row">
        {sheet.segments.map((segment) => {
          const approved = !!segment.approvedAt;
          const submitted = !!segment.submittedAt;
          const state = approved ? 'approved' : submitted ? 'submitted' : 'open';
          return (
            <div
              key={segment.start}
              className={clsx(
                'surface-card flex items-center gap-1.5 rounded-chip border py-0.75 pr-1.25 pl-2.5',
                // The border is see-through green or indigo over the chip (DD-038).
                approved ? 'border-indigo-9/45' : submitted ? 'border-green-9/40' : 'border-subtle',
              )}
              data-state={state}
            >
              {/* The chip beside it says the state in words, so the shape has no label of its own. */}
              <StatusDot {...segmentStatus({ committed: submitted, locked: approved })} />
              <span className="font-mono text-caption text-secondary">{segRange(segment.start, segment.end)}</span>
              <Chip tone={approved ? 'accent' : submitted ? 'green' : 'neutral'} mono={true}>
                {MK.t(state)}
              </Chip>
              {approved ? (
                // Only an admin can release it now.
                <span className="pr-1.25 text-tiny text-muted">{MK.t('approved by admin')}</span>
              ) : (
                // The week's main action, submit, is a filled secondary button; withdraw stays ghost.
                <Button
                  variant={submitted ? 'ghost' : 'secondary'}
                  size="sm"
                  icon={submitted ? undefined : Check}
                  onClick={() => (submitted ? sheet.withdraw(segment) : sheet.submit(segment))}
                >
                  {MK.t(submitted ? 'withdraw' : 'submit')}
                </Button>
              )}
            </div>
          );
        })}
      </div>
      {(sheet.loaded ? days : []).map((day) => {
        const rows = sheet.rows.filter((row) => row.date === day);
        if (!rows.length && day > today) return null;
        return (
          <div key={day} className="mb-5.5">
            <div className="mb-1 flex items-baseline gap-2">
              <SectionLabel
                dot={day === today ? <StatusDot state="outline" color="var(--bg-accent)" size={7} /> : null}
              >
                {MK.fmtDayShort(day) + (day === today ? ' · ' + MK.t('today') : '')}
              </SectionLabel>
              <span className={clsx('ml-auto font-mono text-tiny', rows.length ? 'text-secondary' : 'text-muted')}>
                {rows.length ? MK.fmtHours(sumMinutes(rows)) + MK.t('h') : '—'}
              </span>
            </div>
            <TimeGrid date={day} sheet={sheet} admin={admin} compact={true} />
          </div>
        );
      })}
      {sheet.loaded && <GridFooter rows={sheet.rows} admin={admin} />}
      <SyntaxHint />
    </div>
  );
}
