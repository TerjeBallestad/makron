import React from 'react';
import { useQuery } from '@tanstack/react-query';
import MK from '../../i18n';
import { Button, Chip, IconButton, Input, Tooltip } from '@terjeballestad/bob';
import { Plus, Trash2, UserMinus } from 'lucide-react';
import { clsx } from 'clsx';
import { useSave } from '../../save';
import { assign, assignmentsQuery, deleteRate, endAssignment, membersQuery, setRate } from '../../server';
import type { Assignment } from '../../server';
import { toast } from '../../toast';
import { CommitInput } from '../CommitInput';
import { OptionSelect } from '../OptionSelect';
import { empty, hint, label, small, smallMono } from './section';

/** "1 200,50" is 1200.5. Null is not a number. */
function parseRate(text: string): number | null {
  const plain = text.replace(/\s/g, '').replace(',', '.');
  return /^\d+(\.\d+)?$/.test(plain) ? Number(plain) : null;
}

function rateIn(text: string): number | null {
  const rate = parseRate(text);
  if (rate === null) toast(MK.t('Write the rate as a number, such as 1200'));
  return rate;
}

/** The people on one project, each with rates that count from a date (DD-031). */
export function Staffing({ projectId }: { projectId: string }) {
  const members = useQuery(membersQuery).data ?? [];
  const all = useQuery(assignmentsQuery).data;
  const here = all?.filter((assignment) => assignment.projectId === projectId) ?? [];
  // Somebody taken off keeps their rates, which still price the hours that wait for approval.
  const people = [...here.filter((a) => !a.endedAt), ...here.filter((a) => a.endedAt)];
  const nameOf = (memberId: string) => members.find((member) => member.id === memberId)?.name ?? '';
  const free = members.filter(
    (member) => !member.deactivatedAt && !here.some((a) => a.memberId === member.id && !a.endedAt),
  );
  return (
    <div className="surface-card mb-2 rounded-sm p-3 shadow-card" data-tt="staffing">
      {all && people.length === 0 && <div className={empty}>{MK.t('Nobody is on this project yet.')}</div>}
      {people.map((assignment) => (
        <PersonRates key={assignment.id} assignment={assignment} name={nameOf(assignment.memberId)} />
      ))}
      {free.length > 0 && <AddPerson projectId={projectId} free={free.map((m) => ({ value: m.id, label: m.name }))} />}
      <div className={hint}>
        {MK.t('A new rate counts from its date. Approved hours keep the rate they were approved with.')}
      </div>
    </div>
  );
}

function PersonRates({ assignment, name }: { assignment: Assignment; name: string }) {
  const [adding, setAdding] = React.useState(false);
  const rate = useSave((next: { from: string; rate: number }) => setRate(assignment.id, next.from, next.rate));
  const drop = useSave((from: string) => deleteRate(assignment.id, from));
  const end = useSave(() => endAssignment(assignment.id));
  return (
    <div className="grid grid-cols-[1fr_340px] items-start gap-2 border-b border-subtle py-1.5" data-tt="person">
      <span className="flex items-center gap-2 py-1">
        <span className="truncate text-body text-primary">{name}</span>
        {assignment.endedAt ? (
          <Chip mono={true}>{MK.t('ended')}</Chip>
        ) : (
          <Tooltip label={MK.t('Take off the project')} delay="toolbar">
            <IconButton
              size="xs"
              aria-label={MK.t('Take off the project')}
              icon={UserMinus}
              onClick={() => end.mutate()}
            />
          </Tooltip>
        )}
      </span>
      <div className="flex flex-col gap-1">
        {assignment.rates.length === 0 && !adding && (
          <span className="py-1 text-caption text-muted">{MK.t('No rate: new hours are not billable.')}</span>
        )}
        {assignment.rates.map(({ validFrom, rate: current }) => (
          <div key={validFrom} className="flex items-center gap-2">
            <CommitInput
              label={MK.t('Rate from') + ' ' + validFrom}
              value={String(current).replace('.', MK.lang === 'no' ? ',' : '.')}
              onCommit={async (text) => {
                const next = rateIn(text);
                if (next !== null) await rate.mutateAsync({ from: validFrom, rate: next });
              }}
              className={clsx(smallMono, 'w-24')}
            />
            <span className={clsx(label, 'flex-1')}>
              {MK.t('kr per hour')} {MK.t('from')} <span className="font-mono text-caption">{validFrom}</span>
            </span>
            <Tooltip label={MK.t('Delete rate')} delay="toolbar">
              <IconButton
                size="xs"
                aria-label={MK.t('Delete rate')}
                icon={Trash2}
                onClick={() => drop.mutate(validFrom)}
              />
            </Tooltip>
          </div>
        ))}
        {adding ? (
          <RateForm
            action={MK.t('Save')}
            busy={rate.isPending}
            onSubmit={(next) => next && rate.mutate(next, { onSuccess: () => setAdding(false) })}
          />
        ) : (
          <Button variant="ghost" size="xs" icon={Plus} className="self-start" onClick={() => setAdding(true)}>
            {MK.t('New rate')}
          </Button>
        )}
      </div>
    </div>
  );
}

interface RateFormProps {
  action: string;
  busy: boolean;
  /** Without a rate the form gives null, or refuses when it is not optional. */
  optional?: boolean;
  onSubmit: (rate: { from: string; rate: number } | null) => void;
}

function RateForm({ action, busy, optional = false, onSubmit }: RateFormProps) {
  const [text, setText] = React.useState('');
  const [from, setFrom] = React.useState(MK.todayStr());
  const submit = () => {
    if (busy || !from) return;
    if (optional && !text.trim()) return onSubmit(null);
    const rate = rateIn(text);
    if (rate !== null) onSubmit({ from, rate });
  };
  return (
    <div
      className="flex items-center gap-2"
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) submit();
      }}
    >
      <Input
        placeholder={MK.t('Rate per hour')}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className={clsx(smallMono, 'w-24')}
      />
      <Input
        type="date"
        aria-label={MK.t('From')}
        value={from}
        onChange={(e) => setFrom(e.target.value)}
        className={clsx(smallMono, 'flex-1')}
      />
      <Button variant="secondary" size="sm" disabled={busy || !from} onClick={submit}>
        {action}
      </Button>
    </div>
  );
}

function AddPerson({ projectId, free }: { projectId: string; free: { value: string; label: string }[] }) {
  const [picked, setPicked] = React.useState('');
  // The last person picked can be on the project by now.
  const memberId = free.some((person) => person.value === picked) ? picked : free[0].value;
  const add = useSave(async (rate: { from: string; rate: number } | null) => {
    const { id } = await assign(memberId, projectId);
    if (rate) await setRate(id, rate.from, rate.rate);
  });
  return (
    <div className="grid grid-cols-[1fr_340px] items-center gap-2 pt-2.5">
      <OptionSelect label={MK.t('Person')} value={memberId} onChange={setPicked} options={free} className={small} />
      <RateForm
        // A new form for the next person.
        key={free.length}
        action={MK.t('Add')}
        busy={add.isPending}
        optional={true}
        onSubmit={(rate) => add.mutate(rate)}
      />
    </div>
  );
}
