import React from 'react';
import { useQuery } from '@tanstack/react-query';
import MK from '../../i18n';
import { Chip, Icon } from '@terjeballestad/bob';
import { Box } from 'lucide-react';
import { clsx } from 'clsx';
import { projectClass } from '../../projectColor';
import { entryRow, formatTime } from '../../rows';
import { messageOf } from '../../save';
import { entriesQuery, projectsQuery, reportQuery } from '../../server';
import { BillChip } from '../grid/BillCell';
import { bodyRow, cell, empty, errLine, num, page, pageTitle, table } from './page';

/** One project, with the person's own hours on it. Everybody's hours are in Reports. */
export function ProjectPage({ id, admin }: { id: string; admin: boolean }) {
  const projects = useQuery(projectsQuery);
  // The server gives a year of entries at a time. Some of it is ahead, for hours logged early.
  const today = MK.todayStr();
  const entries = useQuery(entriesQuery(MK.addDays(today, -335), MK.addDays(today, 30)));
  const report = useQuery(reportQuery('own'));
  const error = projects.error ?? entries.error ?? report.error;
  const project = projects.data?.find((one) => one.id === id);
  if (error || !projects.data || !project)
    return (
      <div className={page}>
        {error ? (
          <div className={errLine}>{messageOf(error)}</div>
        ) : (
          <p className="text-body text-muted">
            {MK.t(projects.data ? 'Project not found — it may have been removed.' : 'Loading…')}
          </p>
        )}
      </div>
    );
  const total = report.data?.find(({ projectId }) => projectId === id);
  const rows = entries.data?.filter(({ projectId }) => projectId === id).reverse();
  const color = projectClass(projects.data, id);
  const cols = admin ? 'grid-cols-[80px_130px_170px_1fr_60px_70px]' : 'grid-cols-[80px_130px_170px_1fr_70px]';
  return (
    <div className={page}>
      <div className="mb-1.5 flex items-baseline gap-2.5">
        {/* The project's mark, as in the sidebar: Box in the project colour (DD-042). */}
        <Icon icon={Box} size="md" className={clsx('self-center', color)} />
        <span className={clsx('font-mono text-subhead', color)}>{project.code}</span>
        <h1 className={pageTitle}>{project.name}</h1>
      </div>
      <div className="mb-5 flex gap-2" data-tt="project-totals">
        {project.clientName && <Chip>{project.clientName}</Chip>}
        {report.data && <Chip mono={true}>{MK.fmtHours(total?.minutes ?? 0) + MK.t('h') + ' ' + MK.t('total')}</Chip>}
        {admin && report.data && (
          <Chip mono={true} tone="green">
            {MK.fmtMoney(total?.amount ?? 0)}
          </Chip>
        )}
      </div>
      <div className={table}>
        {!rows && <div className={empty}>{MK.t('Loading…')}</div>}
        {rows?.length === 0 && report.data && !total && (
          <div className={empty}>{MK.t('You have no hours on this project yet.')}</div>
        )}
        {rows?.map((entry) => (
          <div key={entry.id} className={clsx(bodyRow, cols)} data-tt="project-row">
            <span className={clsx(cell, 'font-mono text-caption text-secondary')}>{entry.date.slice(5)}</span>
            <span className={clsx(cell, 'font-mono text-caption text-primary')}>
              {formatTime(entryRow(entry, entry.id))}
            </span>
            <span className={clsx(cell, 'truncate text-body text-primary')}>{entry.label}</span>
            <span className={clsx(cell, 'truncate text-body text-secondary')}>{entry.note}</span>
            {/* Only an admin sees what is billable (DD-034). */}
            {admin && (
              <span className="px-3 py-1">
                <BillChip billable={!!entry.billable} />
              </span>
            )}
            <span className={clsx(cell, num, 'text-primary')}>{MK.fmtHours(entry.minutes)}</span>
          </div>
        ))}
        {rows && total && total.entries > rows.length && (
          <div className={empty}>{MK.t('Older hours are not listed here, but they are in the total.')}</div>
        )}
      </div>
    </div>
  );
}
