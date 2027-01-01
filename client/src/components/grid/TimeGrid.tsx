// TimeGrid — spreadsheet-style entry grid with smart time cell + task autocomplete
import React from 'react';
import MK, { head } from '../../i18n';
import { Chip } from '@terjeballestad/bob';
import { clsx } from 'clsx';
import { EntryRow, LockedRow } from './EntryRow';
import { NewRow } from './NewRow';
import { segmentOf } from '../../timesheet';
import type { Timesheet } from '../../timesheet';
import type { GridCell, RegisterCell, NavigateCell } from '../../types';

// The grid defines the shared column tracks as --mk-cols, which the header row, EntryRow and
// NewRow all read (grid-cols-(--mk-cols)). Employees have no bill column (SB-022), so their track
// set is one column shorter.
const COLS_ADMIN = '[--mk-cols:148px_224px_1fr_58px_76px_26px]';
const COLS_EMPLOYEE = '[--mk-cols:148px_224px_1fr_76px_26px]';
const HEADER_CELL = 'px-2.25 text-label text-muted';

interface TimeGridProps {
  date: string;
  sheet: Timesheet;
  admin: boolean;
  compact?: boolean;
}

export function TimeGrid({ date, sheet, admin, compact }: TimeGridProps) {
  const refs = React.useRef<Record<string, GridCell>>({});
  const pending = React.useRef<string | null>(null);
  const rows = sheet.rows.filter((row) => row.date === date);
  // Submitted hours are read-only for the person, an admin's own too, until they withdraw them.
  // Approved hours are, until an admin releases them.
  const segment = segmentOf(sheet.segments, date);
  const approved = !!segment?.approvedAt;
  const locked = approved || !!segment?.submittedAt;
  // A draft was never submitted, so the person can still move or delete it.
  const isLocked = (kind: string) => locked && kind !== 'draft';
  const rowIds = rows.filter((row) => !isLocked(row.kind)).map((row) => row.key);
  if (!locked) rowIds.push('new');
  // SB-011/SB-022: the bill cell is column 3 and admin-only; employees have no
  // bill column at all, so their grid ends at note (col 2) and ArrowRight from
  // note has nowhere to go.
  const maxCol = admin ? 3 : 2;
  React.useEffect(() => {
    if (pending.current) {
      const el = refs.current[pending.current];
      if (el) {
        el.focus();
        if ('select' in el) el.select();
      }
      pending.current = null;
    }
  });
  const reg: RegisterCell = (id, col) => (el) => {
    if (el) refs.current[id + ':' + col] = el;
    else delete refs.current[id + ':' + col];
  };
  const nav: NavigateCell = (rowId, col, dir) => {
    const r = rowIds.indexOf(rowId);
    let nr = r,
      nc = col;
    if (dir === 'up') nr = r - 1;
    else if (dir === 'down') nr = r + 1;
    else if (dir === 'left') nc = col - 1;
    else if (dir === 'right') nc = col + 1;
    if (nr < 0 || nr >= rowIds.length || nc < 0 || nc > maxCol) return;
    if (rowIds[nr] === 'new') nc = 0;
    const el = refs.current[rowIds[nr] + ':' + nc];
    if (el) {
      el.focus();
      if ('select' in el) el.select();
    }
  };
  const focusLater = (key: string) => {
    pending.current = key;
  };

  return (
    <div className={clsx('font-sans', admin ? COLS_ADMIN : COLS_EMPLOYEE)}>
      {!compact && (
        <div className="grid grid-cols-(--mk-cols) gap-0 border-b border-subtle pb-1.25">
          {/* `$` has no translation on purpose: a symbol reads the same in both languages. */}
          {(admin ? ['time', 'task', 'note', '$'] : ['time', 'task', 'note']).map((header) => (
            <span key={header} className={HEADER_CELL}>
              {head(header)}
            </span>
          ))}
          <span className={clsx(HEADER_CELL, 'text-right font-mono')}>{'Σ ' + head('hours')}</span>
          <span></span>
        </div>
      )}
      {locked && (
        <div className="flex items-center gap-2 px-2.25 pt-0.75 pb-1">
          <Chip tone={approved ? 'accent' : 'green'} mono={true}>
            {MK.t(approved ? 'approved' : 'submitted')}
          </Chip>
          <span className="text-tiny text-muted">
            {MK.t(approved ? 'read-only — an admin can release it' : 'read-only — withdraw it at the top of the week')}
          </span>
        </div>
      )}
      {rows.map((row) =>
        isLocked(row.kind) ? (
          <LockedRow key={row.key} row={row} admin={admin} />
        ) : (
          <EntryRow key={row.key} row={row} sheet={sheet} reg={reg} nav={nav} admin={admin} />
        ),
      )}
      {!locked && (
        <NewRow
          key="new"
          date={date}
          sheet={sheet}
          reg={reg}
          nav={nav}
          focusLater={focusLater}
          empty={rows.length === 0}
        />
      )}
    </div>
  );
}
