import React from 'react';
import MK from '../../i18n';
import { StatusDot, Button, Chip, IconButton, Tooltip } from '@terjeballestad/bob';
import { Trash2 } from 'lucide-react';
import { clsx } from 'clsx';
import { formatTime, isRunning, minutesOf } from '../../rows';
import type { Row } from '../../rows';
import type { Timesheet } from '../../timesheet';
import { gridRow } from './cells';
import { TimeCell } from './TimeCell';
import { TaskCell, TaskName } from './TaskCell';
import { NoteCell } from './NoteCell';
import { BillCell, BillChip } from './BillCell';
import type { RegisterCell, NavigateCell } from '../../types';

const HOURS_CELL = 'flex items-center justify-end gap-1.5 px-2.25';
const HOURS = 'font-mono text-caption';
const LOCKED_CELL = 'truncate px-2.25 py-1.5';
// BOB GAP: white at 1.4% has no Bob step, so the locked row's stripes keep their value.
const LOCKED_STRIPES =
  'bg-[repeating-linear-gradient(-45deg,transparent,transparent_6px,rgba(255,255,255,0.014)_6px,rgba(255,255,255,0.014)_12px)]';

/** Says that an admin changed the hours. A native title, kept on purpose: the marker is text, not a
 *  control, and the title spells out its short word. Bob's Tooltip needs a focusable child (SB-038). */
export const EditedMark = () => (
  <span className="flex-none font-mono text-tiny text-accent" title={MK.t('edited by admin')}>
    ✎ {MK.t('edited')}
  </span>
);

/** Hours that are submitted or approved: dimmed and striped, with nothing to edit or focus. */
export function LockedRow({ row, admin }: { row: Row; admin: boolean }) {
  return (
    <div className={clsx(gridRow, 'opacity-72', LOCKED_STRIPES)} data-tt="locked-row">
      <span className={clsx(LOCKED_CELL, 'font-mono text-caption text-muted')}>{formatTime(row)}</span>
      <span className={clsx(LOCKED_CELL, 'flex items-baseline gap-1.5')}>
        <TaskName row={row} />
        {row.editedByAdmin && <EditedMark />}
      </span>
      <span className={clsx(LOCKED_CELL, 'text-body text-muted')}>{row.note}</span>
      {admin && <span className="px-1.5">{row.billable !== undefined && <BillChip billable={row.billable} />}</span>}
      <div className={HOURS_CELL}>
        <span className={clsx(HOURS, 'text-muted')}>{MK.fmtHours(minutesOf(row))}</span>
      </div>
      <span></span>
    </div>
  );
}

interface EntryRowProps {
  row: Row;
  sheet: Timesheet;
  reg: RegisterCell;
  nav: NavigateCell;
  admin: boolean;
}

export function EntryRow({ row, sheet, reg, nav, admin }: EntryRowProps) {
  const running = isRunning(row);
  // Row hover, the running row's stop/hours swap and the delete button's reveal are all driven by
  // CSS (the row is the Tailwind group "row"; its children use group-hover/row), so the row does
  // not draw again on every mouse move.
  return (
    <div className={clsx(gridRow, 'group/row hover:bg-panel-hover')} data-tt="entry-row">
      <TimeCell row={row} sheet={sheet} reg={reg} nav={nav} />
      <TaskCell row={row} sheet={sheet} reg={reg} nav={nav} />
      <div className="flex min-w-0 items-center gap-1.5">
        <NoteCell row={row} sheet={sheet} reg={reg} nav={nav} />
        {!row.assignmentId && (
          <Chip tone="orange" className="shrink-0">
            {MK.t('not saved: needs a project')}
          </Chip>
        )}
      </div>
      {admin && <BillCell row={row} sheet={sheet} reg={reg} nav={nav} />}
      <div className={HOURS_CELL}>
        {running && <StatusDot shape="live" />}
        {running && (
          // The stop button takes the hours' place while a running row is hovered.
          <Button
            variant="danger-tint"
            size="xs"
            className="hidden font-mono group-hover/row:inline"
            onClick={() => sheet.stop(row)}
          >
            {MK.t('stop')}
          </Button>
        )}
        <span className={clsx(HOURS, running ? 'text-green group-hover/row:hidden' : 'text-secondary')}>
          {MK.fmtHours(minutesOf(row))}
        </span>
      </div>
      {/* The delete button, hidden until the row is hovered. Out of the tab order, so its
          tooltip shows on hover only. */}
      <Tooltip label={MK.t('Delete entry')} delay="toolbar">
        <IconButton
          size="xs"
          className="invisible group-hover/row:visible"
          onClick={() => sheet.remove(row)}
          tabIndex={-1}
          aria-label={MK.t('Delete entry')}
          icon={Trash2}
        />
      </Tooltip>
    </div>
  );
}
