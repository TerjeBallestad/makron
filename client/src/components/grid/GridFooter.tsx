import React from 'react';
import MK from '../../i18n';
import type { Row } from '../../rows';
import { sumMinutes } from '../../timesheet';

/** What the rows add up to. Only an admin sees what is billable and the money (DD-034). */
export function GridFooter({ rows, admin }: { rows: Row[]; admin: boolean }) {
  const amount = rows.reduce((sum, row) => sum + (row.amount ?? 0), 0);
  const hours = (some: Row[]) => MK.fmtHours(sumMinutes(some)) + MK.t('h');
  return (
    <div className="flex gap-4.5 px-2.25 pt-2 font-mono text-tiny text-muted" data-tt="grid-footer">
      <span>
        {MK.t('count') + ' '}
        <span className="text-secondary">{rows.length}</span>
      </span>
      {admin && (
        <span className="ml-auto">
          {MK.t('billable') + ' '}
          <span className="text-secondary">{hours(rows.filter((row) => row.billable))}</span>
          {' · ' + MK.fmtMoney(amount)}
        </span>
      )}
      <span className={admin ? undefined : 'ml-auto'}>
        {MK.t('sum') + ' '}
        <span className="text-id text-primary">{hours(rows)}</span>
      </span>
    </div>
  );
}
