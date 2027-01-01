import React from 'react';
import { useQuery } from '@tanstack/react-query';
import MK, { head } from '../../i18n';
import { SegToggle, ProgressBar } from '@terjeballestad/bob';
import { clsx } from 'clsx';
import { firstDay, lastDay, thisMonth } from '../../months';
import { projectClass, projectColor } from '../../projectColor';
import { messageOf } from '../../save';
import { projectsQuery, reportQuery } from '../../server';
import type { ReportRow } from '../../server';
import {
  bodyRow,
  cell,
  code,
  empty,
  errLine,
  figure,
  headerRow,
  headRow,
  num,
  page,
  pageTitle,
  table,
  th,
  totalRow,
} from './page';

/** The period's days. Everything has no bounds. */
function rangeOf(period: string): { from?: string; to?: string } {
  if (period === 'week') {
    const days = MK.weekDates(MK.todayStr());
    return { from: days[0], to: days[6] };
  }
  if (period === 'month') return { from: firstDay(thisMonth()), to: lastDay(thisMonth()) };
  return {};
}

interface Group {
  key: string;
  label: string;
  /** Set when the group is a project. */
  code?: string;
  sub: string;
  minutes: number;
  billable: number;
  amount: number;
}

/** What a row counts towards. Ids, not names: two people or old projects can share a name. */
function groupOf(row: ReportRow, by: string): Pick<Group, 'key' | 'label' | 'code' | 'sub'> {
  if (by === 'person') return { key: row.memberId, label: row.memberName, sub: '' };
  if (by === 'client') return { key: row.clientId ?? '', label: row.clientName ?? MK.t('no client'), sub: '' };
  return { key: row.projectId, label: row.projectName, code: row.projectCode, sub: row.clientName ?? '' };
}

function groupBy(rows: ReportRow[], by: string): Group[] {
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const what = groupOf(row, by);
    const group = groups.get(what.key) ?? { ...what, minutes: 0, billable: 0, amount: 0 };
    groups.set(what.key, group);
    group.minutes += row.minutes;
    group.billable += row.billableMinutes ?? 0;
    group.amount += row.amount ?? 0;
  }
  return [...groups.values()].sort((a, b) => b.minutes - a.minutes);
}

export function ReportsView({ admin }: { admin: boolean }) {
  const [period, setPeriod] = React.useState('week');
  const [by, setBy] = React.useState('project');
  const [scope, setScope] = React.useState('me');
  const { data, error } = useQuery(reportQuery(admin && scope === 'team' ? 'team' : 'own', rangeOf(period)));
  const projects = useQuery(projectsQuery).data ?? [];

  // Only an admin sees what is billable and the money (DD-034).
  const cols = admin
    ? 'grid-cols-[minmax(180px,1fr)_120px_70px_90px_110px]'
    : 'grid-cols-[minmax(180px,1fr)_120px_70px]';
  const rows = groupBy(data ?? [], by);
  const longest = Math.max(1, ...rows.map((row) => row.minutes));
  const sum = (what: 'minutes' | 'billable' | 'amount') => rows.reduce((total, row) => total + row[what], 0);
  const byOptions = [
    { value: 'project', label: MK.t('by project') },
    { value: 'client', label: MK.t('by client') },
  ];
  if (admin) byOptions.push({ value: 'person', label: MK.t('by person') });
  return (
    <div className={page}>
      <div className={clsx(headerRow, 'items-center')}>
        <h1 className={pageTitle}>{MK.t('Reports')}</h1>
        <span className="ml-auto flex flex-wrap justify-end gap-2">
          {admin && (
            <SegToggle
              options={[
                { value: 'me', label: MK.t('me') },
                { value: 'team', label: MK.t('team') },
              ]}
              value={scope}
              onChange={setScope}
            />
          )}
          <SegToggle options={byOptions} value={by} onChange={setBy} />
          <SegToggle
            options={[
              { value: 'week', label: MK.t('this week') },
              { value: 'month', label: MK.t('this month') },
              { value: 'all', label: MK.t('all') },
            ]}
            value={period}
            onChange={setPeriod}
          />
        </span>
      </div>
      {error && <div className={errLine}>{messageOf(error)}</div>}
      <div className={table}>
        <div className={clsx(headRow, cols)}>
          <span className={th}>{head(by)}</span>
          <span className={th}></span>
          <span className={clsx(th, 'text-right')}>{head('hours')}</span>
          {admin && <span className={clsx(th, 'text-right')}>{head('billable')}</span>}
          {admin && <span className={clsx(th, 'text-right')}>{head('amount')}</span>}
        </div>
        {!data && !error && <div className={empty}>{MK.t('Loading…')}</div>}
        {data?.length === 0 && <div className={empty}>{MK.t('Nothing tracked in this period.')}</div>}
        {rows.map((row) => (
          <div key={row.key} className={clsx(bodyRow, cols)} data-tt="report-row">
            <span className={clsx(cell, 'flex min-w-0 items-baseline gap-2 text-body text-primary')}>
              {row.code && <span className={clsx(code, projectClass(projects, row.key))}>{row.code}</span>}
              <span className="truncate">{row.label}</span>
              {row.sub && <span className="shrink-0 text-tiny text-muted">{row.sub}</span>}
            </span>
            <span className="px-3">
              <ProgressBar
                value={row.minutes}
                max={longest}
                width={96}
                color={row.code ? projectColor(projects, row.key) : 'var(--bg-accent)'}
              />
            </span>
            <span className={clsx(cell, num, 'text-primary')}>{MK.fmtHours(row.minutes)}</span>
            {admin && <span className={clsx(cell, num, 'text-secondary')}>{MK.fmtHours(row.billable)}</span>}
            {admin && <span className={clsx(cell, num, 'text-primary')}>{MK.fmtMoney(row.amount)}</span>}
          </div>
        ))}
        {data && (
          <div className={clsx(totalRow, cols)} data-tt="report-total">
            <span className={clsx(cell, 'text-subhead text-primary')}>{MK.t('total')}</span>
            <span></span>
            <span className={clsx(cell, figure, 'text-primary')}>{MK.fmtHours(sum('minutes'))}</span>
            {admin && <span className={clsx(cell, figure, 'text-secondary')}>{MK.fmtHours(sum('billable'))}</span>}
            {admin && <span className={clsx(cell, figure, 'text-primary')}>{MK.fmtMoney(sum('amount'))}</span>}
          </div>
        )}
      </div>
      {admin && (
        <div className="mt-2.5 text-caption text-muted">
          {MK.t('The amount includes hours that are not approved yet. They follow the rates as they are now.')}
        </div>
      )}
    </div>
  );
}
