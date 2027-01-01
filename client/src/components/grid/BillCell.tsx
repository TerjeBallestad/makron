import React from 'react';
import { Chip } from '@terjeballestad/bob';
import MK from '../../i18n';
import type { Row } from '../../rows';
import type { Timesheet } from '../../timesheet';
import type { RegisterCell, NavigateCell } from '../../types';

/**
 * One symbol at two tones (SDD-004): a green `$` is billable, a dimmed one is not. An entry's
 * billability looks the same wherever it shows, so the project page draws the same chip.
 */
export const BillChip = ({ billable }: { billable: boolean }) => (
  <Chip mono={true} tone={billable ? 'green' : 'neutral'}>
    {'$'}
  </Chip>
);

interface BillCellProps {
  row: Row;
  sheet: Timesheet;
  reg: RegisterCell;
  nav: NavigateCell;
}

/** Admins only (SB-022). Hours are billable when the person has a rate that day, unless an admin
 *  says otherwise here (DD-034). Only an entry has it, so a timer and a draft show nothing. */
export function BillCell({ row, sheet, reg, nav }: BillCellProps) {
  if (row.billable === undefined) return <span></span>;
  return (
    <button
      ref={reg(row.key, 3)}
      aria-label={MK.t('billable')}
      aria-pressed={row.billable}
      onClick={() => void sheet.change(row, { billable: !row.billable }).catch(() => {})}
      onKeyDown={(ev) => {
        if (ev.key === 'ArrowDown') {
          ev.preventDefault();
          nav(row.key, 3, 'down');
        } else if (ev.key === 'ArrowUp') {
          ev.preventDefault();
          nav(row.key, 3, 'up');
        } else if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          nav(row.key, 3, 'left');
        }
      }}
      // A bare button around the chip; it keeps Bob's :focus-visible ring.
      className="cursor-pointer border-none bg-transparent px-1.5 py-1 text-left"
    >
      <BillChip billable={row.billable} />
    </button>
  );
}
