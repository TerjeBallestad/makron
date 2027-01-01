// What to invoice a client for one month. The invoice itself is made in the company's bookkeeping
// software (DD-038), so this shows approved hours only: they do not change afterwards.
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import MK, { head } from '../../i18n';
import { Button, IconButton, Tooltip } from '@terjeballestad/bob';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { clsx } from 'clsx';
import { addMonths, thisMonth } from '../../months';
import { projectClass } from '../../projectColor';
import { messageOf } from '../../save';
import { clientsQuery, invoiceQuery, projectsQuery } from '../../server';
import type { InvoiceBasis } from '../../server';
import { toast } from '../../toast';
import { OptionSelect } from '../OptionSelect';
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

const COLS = 'grid-cols-[64px_104px_minmax(150px,1fr)_minmax(110px,1fr)_64px_112px_124px]';

/** "1 234,50 kr". With the øre, unlike elsewhere: the lines must add up to the total. */
function exactMoney(amount: number): string {
  const [kroner, ore] = amount.toFixed(2).split('.');
  return kroner.replace(/\B(?=(\d{3})+$)/g, '\u2009') + (MK.lang === 'no' ? ',' : '.') + ore + ' kr';
}

function markdown(basis: InvoiceBasis, month: string): string {
  // A | or a line break in a note would break the table.
  const row = (cells: string[]) =>
    '| ' + cells.map((text) => text.replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ')).join(' | ') + ' |';
  return [
    `# ${MK.t('Invoice basis')} — ${basis.clientName} — ${MK.fmtMonth(month)}`,
    '',
    row(['date', 'person', 'project', 'task', 'note', 'hours', 'rate', 'amount'].map(head)),
    '|---|---|---|---|---|---:|---:|---:|',
    ...basis.lines.map((line) =>
      row([
        line.date,
        line.memberName,
        line.projectCode,
        line.label,
        line.note,
        MK.fmtHours(line.minutes),
        exactMoney(line.rate),
        exactMoney(line.amount),
      ]),
    ),
    row([
      '',
      '',
      '',
      '',
      `**${MK.t('total')}**`,
      `**${MK.fmtHours(basis.minutes)}**`,
      '',
      `**${exactMoney(basis.amount)}**`,
    ]),
  ].join('\n');
}

export function InvoiceView() {
  const clients = useQuery(clientsQuery);
  const [picked, setPicked] = React.useState<string | null>(null);
  // The month that is over is the one to invoice.
  const [month, setMonth] = React.useState(() => addMonths(thisMonth(), -1));
  // Archived clients can have hours left to invoice, so they come last and not never.
  const all = [...(clients.data ?? [])].sort((a, b) => Number(a.archived) - Number(b.archived));
  const clientId = all.some(({ id }) => id === picked) ? picked! : all[0]?.id;
  return (
    <div className={page}>
      <div className={clsx(headerRow, 'items-center')}>
        <h1 className={pageTitle}>{MK.t('Invoice basis')}</h1>
        <span className="ml-auto flex items-center gap-2">
          {clientId && (
            <OptionSelect
              label={MK.t('Client')}
              value={clientId}
              onChange={setPicked}
              options={all.map(({ id, name, archived }) => ({
                value: id,
                label: archived ? `${name} (${MK.t('archived')})` : name,
              }))}
              className="w-42.5 px-2.5 py-1.25"
            />
          )}
          <Tooltip label={MK.t('Previous month')} delay="toolbar">
            <IconButton
              onClick={() => setMonth(addMonths(month, -1))}
              aria-label={MK.t('Previous month')}
              icon={ChevronLeft}
            />
          </Tooltip>
          <span className="w-17 text-center text-body text-secondary" data-tt="month">
            {MK.fmtMonth(month)}
          </span>
          <Tooltip label={MK.t('Next month')} delay="toolbar">
            <IconButton
              onClick={() => setMonth(addMonths(month, 1))}
              aria-label={MK.t('Next month')}
              icon={ChevronRight}
            />
          </Tooltip>
        </span>
      </div>
      {clients.error && <div className={errLine}>{messageOf(clients.error)}</div>}
      {clients.data?.length === 0 && <div className={empty}>{MK.t('No clients yet.')}</div>}
      {clientId && <Basis clientId={clientId} month={month} />}
    </div>
  );
}

function Basis({ clientId, month }: { clientId: string; month: string }) {
  const { data: basis, error } = useQuery(invoiceQuery(clientId, month));
  const projects = useQuery(projectsQuery).data ?? [];
  if (error) return <div className={errLine}>{messageOf(error)}</div>;
  if (!basis) return <div className={empty}>{MK.t('Loading…')}</div>;
  const copy = () =>
    navigator.clipboard.writeText(markdown(basis, month)).then(
      () => toast(MK.t('Copied as markdown')),
      () => toast(MK.t('The browser did not allow copying')),
    );
  return (
    <>
      <div className="mb-3 flex items-end gap-3">
        {basis.notApproved.length > 0 && (
          <div className="text-body text-secondary" data-tt="not-approved">
            <div>{MK.t('Not complete: these billable hours are not approved, and are not in the total.')}</div>
            {basis.notApproved.map(({ memberId, memberName, minutes }) => (
              <div key={memberId} className="text-muted">
                {memberName + ' '}
                <span className="font-mono text-caption">{MK.fmtHours(minutes) + MK.t('h')}</span>
              </div>
            ))}
          </div>
        )}
        <Button
          variant="secondary"
          size="sm"
          className="ml-auto shrink-0"
          onClick={() => void copy()}
          disabled={!basis.lines.length}
        >
          {MK.t('copy as markdown')}
        </Button>
      </div>
      <div className={table}>
        <div className={clsx(headRow, COLS)}>
          {['date', 'person', 'task', 'note'].map((name) => (
            <span key={name} className={th}>
              {head(name)}
            </span>
          ))}
          {['hours', 'rate', 'amount'].map((name) => (
            <span key={name} className={clsx(th, 'text-right')}>
              {head(name)}
            </span>
          ))}
        </div>
        {basis.lines.length === 0 && (
          <div className={empty}>
            {MK.t('No approved billable hours for ') + basis.clientName + MK.t(' in ') + MK.fmtMonth(month) + '.'}
          </div>
        )}
        {basis.lines.map((line) => (
          <div key={line.entryId} className={clsx(bodyRow, COLS)} data-tt="invoice-line">
            <span className={clsx(cell, 'font-mono text-caption text-secondary')}>{line.date.slice(5)}</span>
            <span className={clsx(cell, 'truncate text-body text-secondary')}>{line.memberName}</span>
            <span className={clsx(cell, 'flex min-w-0 items-baseline gap-1.75 text-body text-primary')}>
              <span className={clsx(code, projectClass(projects, line.projectId))}>{line.projectCode}</span>
              <span className="truncate">{line.label}</span>
            </span>
            <span className={clsx(cell, 'truncate text-body text-secondary')}>{line.note}</span>
            <span className={clsx(cell, num, 'text-primary')}>{MK.fmtHours(line.minutes)}</span>
            <span className={clsx(cell, num, 'text-secondary')}>{exactMoney(line.rate)}</span>
            <span className={clsx(cell, num, 'text-primary')}>{exactMoney(line.amount)}</span>
          </div>
        ))}
        <div className={clsx(totalRow, COLS)} data-tt="invoice-total">
          <span className={clsx(cell, 'col-start-1 col-end-5 text-subhead text-primary')}>
            {MK.t('total') + ' — ' + basis.clientName + ' · ' + MK.fmtMonth(month)}
          </span>
          <span className={clsx(cell, figure, 'text-primary')}>{MK.fmtHours(basis.minutes)}</span>
          <span className={clsx(cell, figure, 'col-start-6 col-end-8 text-primary')}>{exactMoney(basis.amount)}</span>
        </div>
      </div>
    </>
  );
}
