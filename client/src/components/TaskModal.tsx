import React from 'react';
import MK from '../i18n';
import { Button, Modal, FormRow, Input } from '@terjeballestad/bob';
import { messageOf, useSave } from '../save';
import { createTemplate } from '../server';
import type { Project, Template } from '../server';
import { OptionSelect } from './OptionSelect';

/** What the person can log hours on: "no project" and the projects they are on. */
export const workOptions = (projects: Project[]) => [
  { value: '', label: '— ' + MK.t('no project') },
  ...projects.flatMap(({ assignmentId, archived, code, name, clientName }) =>
    assignmentId && !archived
      ? [{ value: assignmentId, label: code + ' · ' + name + (clientName ? ' (' + clientName + ')' : '') }]
      : [],
  ),
];

interface TaskModalProps {
  name: string;
  projects: Project[];
  onCreated?: (template: Template) => void;
  onClose: () => void;
}

/** Makes one of the person's own task templates. */
export function TaskModal({ name: initial, projects, onCreated, onClose }: TaskModalProps) {
  const options = workOptions(projects);
  const [name, setName] = React.useState(initial);
  const [assignmentId, setAssignmentId] = React.useState((options[1] ?? options[0]).value);
  const create = useSave(createTemplate, { quiet: true });
  const save = () => {
    if (name.trim() && !create.isPending)
      create.mutate(
        { label: name, assignmentId: assignmentId || null },
        {
          onSuccess: (template) => {
            onCreated?.(template);
            onClose();
          },
        },
      );
  };
  return (
    <Modal
      title={MK.t('New task')}
      onClose={onClose}
      size="sm"
      footer={[
        <Button key="c" variant="ghost" size="sm" onClick={onClose}>
          {MK.t('cancel')}
        </Button>,
        <Button key="s" variant="primary" size="sm" onClick={save} disabled={!name.trim() || create.isPending}>
          {MK.t('create task')}
        </Button>,
      ]}
    >
      <div
        onKeyDown={(ev) => {
          // Bob's Select list is a portal, and React keyboard events bubble along the React tree,
          // so an Enter that picks a project reaches this div too. Only an Enter from a field
          // inside the div saves.
          if (!ev.currentTarget.contains(ev.target as Node)) return;
          if (ev.key === 'Enter') {
            ev.preventDefault();
            save();
          }
        }}
      >
        <FormRow label={MK.t('Task name *')}>
          <Input
            autoFocus={true}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={MK.t('e.g. Checkout flow')}
          />
        </FormRow>
        <FormRow label={MK.t('Project')}>
          <OptionSelect value={assignmentId} onChange={setAssignmentId} options={options} />
        </FormRow>
        {create.error && <div className="text-caption text-danger">{messageOf(create.error)}</div>}
      </div>
    </Modal>
  );
}
