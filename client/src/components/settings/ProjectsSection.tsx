import React from 'react';
import { useQuery } from '@tanstack/react-query';
import MK, { head } from '../../i18n';
import { SectionLabel, Button, IconButton, Input, Tooltip } from '@terjeballestad/bob';
import { Archive, Plus, Users } from 'lucide-react';
import { clsx } from 'clsx';
import { projectClass } from '../../projectColor';
import { useSave } from '../../save';
import {
  assignmentsQuery,
  clientsQuery,
  createProject,
  editProject,
  projectsQuery,
  setProjectClient,
} from '../../server';
import type { Project } from '../../server';
import { toast } from '../../toast';
import { CommitInput } from '../CommitInput';
import { OptionSelect } from '../OptionSelect';
import { Staffing } from './Staffing';
import {
  code as codeClass,
  empty,
  form,
  headRow,
  hint,
  row,
  section,
  sectionLabel,
  small,
  smallBox,
  th,
} from './section';

const COLS = 'grid-cols-[110px_1fr_170px_90px_26px]';

export function ProjectsSection() {
  const all = useQuery(projectsQuery).data;
  const projects = all?.filter((project) => !project.archived);
  const clients = useQuery(clientsQuery).data ?? [];
  const assignments = useQuery(assignmentsQuery).data ?? [];
  const [creating, setCreating] = React.useState(false);
  const [open, setOpen] = React.useState<string | null>(null);
  const edit = useSave(({ id, ...change }: { id: string; code?: string; name?: string; archived?: boolean }) =>
    editProject(id, change),
  );
  const move = useSave((to: { id: string; clientId: string | null }) => setProjectClient(to.id, to.clientId));

  // An archived client takes no new projects, but a project that has one still shows it.
  const clientOptions = (current: string | null) => [
    { value: '', label: '— ' + MK.t('no client') },
    ...clients
      .filter((client) => !client.archived || client.id === current)
      .map((client) => ({ value: client.id, label: client.name })),
  ];
  const peopleOn = (project: Project) =>
    assignments.filter((assignment) => assignment.projectId === project.id && !assignment.endedAt).length;

  return (
    <div className={section} data-tt="settings-projects">
      <SectionLabel
        className={sectionLabel}
        action={
          <Button variant="ghost" size="sm" icon={Plus} onClick={() => setCreating(!creating)}>
            {MK.t('New project')}
          </Button>
        }
      >
        {MK.t('Projects')}
      </SectionLabel>
      {creating && <NewProject clientOptions={clientOptions(null)} onDone={() => setCreating(false)} />}
      <div className={clsx(headRow, COLS)}>
        {['code', 'name', 'client'].map((header) => (
          <span key={header} className={th}>
            {head(header)}
          </span>
        ))}
      </div>
      {projects?.map((project) => (
        <React.Fragment key={project.id}>
          <div className={clsx(row, COLS)} data-tt="row">
            <CommitInput
              label={MK.t('Code')}
              value={project.code}
              onCommit={(next) => edit.mutateAsync({ id: project.id, code: next.toUpperCase() })}
              className={clsx(smallBox, codeClass, projectClass(all ?? [], project.id))}
            />
            <CommitInput
              label={MK.t('Name')}
              value={project.name}
              onCommit={(next) => edit.mutateAsync({ id: project.id, name: next })}
              className={small}
            />
            <OptionSelect
              label={head('client')}
              value={project.clientId ?? ''}
              onChange={(value) => move.mutate({ id: project.id, clientId: value || null })}
              options={clientOptions(project.clientId)}
              className={small}
            />
            <Button
              variant="ghost"
              size="sm"
              icon={Users}
              aria-label={MK.t('People')}
              aria-expanded={open === project.id}
              onClick={() => setOpen(open === project.id ? null : project.id)}
            >
              {String(peopleOn(project))}
            </Button>
            <Tooltip label={MK.t('Archive')} delay="toolbar">
              <IconButton
                size="xs"
                onClick={() =>
                  edit.mutate(
                    { id: project.id, archived: true },
                    { onSuccess: () => toast(project.code + ' ' + MK.t('archived')) },
                  )
                }
                aria-label={MK.t('Archive')}
                icon={Archive}
              />
            </Tooltip>
          </div>
          {open === project.id && <Staffing projectId={project.id} />}
        </React.Fragment>
      ))}
      {projects?.length === 0 && <div className={empty}>{MK.t('No projects yet')}</div>}
      <div className={hint}>{MK.t('Somebody must be on a project to log hours on it.')}</div>
    </div>
  );
}

interface NewProjectProps {
  clientOptions: { value: string; label: string }[];
  onDone: () => void;
}

function NewProject({ clientOptions, onDone }: NewProjectProps) {
  const [name, setName] = React.useState('');
  // Null follows the name, until the person writes a code of their own.
  const [typedCode, setTypedCode] = React.useState<string | null>(null);
  const [clientId, setClientId] = React.useState('');
  const create = useSave(createProject);
  const code = typedCode ?? (name.trim() ? MK.projectCode(name) : '');
  const ready = !!name.trim() && !!code.trim() && !create.isPending;
  const submit = () => {
    if (ready) create.mutate({ name, code, clientId: clientId || null }, { onSuccess: onDone });
  };
  return (
    <div className={clsx(form, 'mb-2 grid-cols-[1fr_110px_170px_auto]')}>
      <Input
        autoFocus={true}
        placeholder={MK.t('Name')}
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
        }}
        className={small}
      />
      <Input
        placeholder={MK.t('Code')}
        value={code}
        onChange={(e) => setTypedCode(e.target.value.toUpperCase())}
        onKeyDown={(e) => {
          if (e.key === 'Enter') submit();
        }}
        className={clsx(smallBox, codeClass)}
      />
      <OptionSelect
        label={head('client')}
        value={clientId}
        onChange={setClientId}
        options={clientOptions}
        className={small}
      />
      <Button variant="primary" size="sm" disabled={!ready} onClick={submit}>
        {MK.t('Create project')}
      </Button>
    </div>
  );
}
