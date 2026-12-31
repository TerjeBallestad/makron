import React from 'react';
import { useQuery } from '@tanstack/react-query';
import MK, { head } from '../../i18n';
import { SectionLabel, Button, IconButton, Input, Tooltip } from '@terjeballestad/bob';
import { Archive, Plus } from 'lucide-react';
import { clsx } from 'clsx';
import { useSave } from '../../save';
import { clientsQuery, createClientNamed, editClient } from '../../server';
import { toast } from '../../toast';
import { CommitInput } from '../CommitInput';
import { empty, form, headRow, row, section, sectionLabel, small, th } from './section';

const COLS = 'grid-cols-[1fr_26px]';

export function ClientsSection() {
  const clients = useQuery(clientsQuery).data?.filter((client) => !client.archived);
  const [name, setName] = React.useState<string | null>(null);
  const create = useSave(createClientNamed);
  const rename = useSave((edit: { id: string; name: string }) => editClient(edit.id, { name: edit.name }));
  const archive = useSave((id: string) => editClient(id, { archived: true }));
  const submit = () => {
    if (name?.trim() && !create.isPending) create.mutate(name, { onSuccess: () => setName(null) });
  };
  return (
    <div className={section} data-tt="settings-clients">
      <SectionLabel
        className={sectionLabel}
        action={
          <Button variant="ghost" size="sm" icon={Plus} onClick={() => setName(name === null ? '' : null)}>
            {MK.t('New client')}
          </Button>
        }
      >
        {MK.t('Clients')}
      </SectionLabel>
      {name !== null && (
        <div
          className={clsx(form, 'mb-2 grid-cols-[1fr_auto]')}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
          }}
        >
          <Input
            autoFocus={true}
            placeholder={MK.t('Name')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={small}
          />
          <Button variant="primary" size="sm" disabled={!name.trim() || create.isPending} onClick={submit}>
            {MK.t('Create client')}
          </Button>
        </div>
      )}
      <div className={clsx(headRow, COLS)}>
        <span className={th}>{head('name')}</span>
      </div>
      {clients?.map((client) => (
        <div key={client.id} className={clsx(row, COLS)} data-tt="row">
          <CommitInput
            label={MK.t('Name')}
            value={client.name}
            onCommit={(next) => rename.mutateAsync({ id: client.id, name: next })}
            className={small}
          />
          <Tooltip label={MK.t('Archive')} delay="toolbar">
            <IconButton
              size="xs"
              onClick={() => archive.mutate(client.id, { onSuccess: () => toast(MK.t('Client archived')) })}
              aria-label={MK.t('Archive')}
              icon={Archive}
            />
          </Tooltip>
        </div>
      ))}
      {clients?.length === 0 && <div className={empty}>{MK.t('No clients yet.')}</div>}
    </div>
  );
}
