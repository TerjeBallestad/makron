import React from 'react';
import { useQuery } from '@tanstack/react-query';
import MK, { head } from '../../i18n';
import { SectionLabel, Button, IconButton, Tooltip } from '@terjeballestad/bob';
import { Plus, Trash2 } from 'lucide-react';
import { clsx } from 'clsx';
import { useSave } from '../../save';
import { deleteTemplate, projectsQuery, saveTemplate, templatesQuery } from '../../server';
import type { Template } from '../../server';
import { CommitInput } from '../CommitInput';
import { OptionSelect } from '../OptionSelect';
import { TaskModal, workOptions } from '../TaskModal';
import { empty, headRow, hint, row, section, sectionLabel, small, th } from './section';

const COLS = 'grid-cols-[1fr_190px_26px]';

/** The person's own task templates. Nobody else sees them. */
export function TasksSection() {
  const templates = useQuery(templatesQuery).data;
  const projects = useQuery(projectsQuery).data;
  const [creating, setCreating] = React.useState(false);
  const save = useSave(({ id, label, assignmentId }: Template) => saveTemplate(id, { label, assignmentId }));
  const remove = useSave(deleteTemplate);

  const optionsFor = ({ assignmentId }: Template) => {
    const options = workOptions(projects ?? []);
    // The person was taken off the project, or it was archived.
    if (projects && assignmentId && !options.some((option) => option.value === assignmentId))
      options.push({ value: assignmentId, label: MK.t('ended project') });
    return options;
  };
  return (
    <div className={section} data-tt="settings-tasks">
      <SectionLabel
        className={sectionLabel}
        action={
          <Button variant="ghost" size="sm" icon={Plus} onClick={() => setCreating(true)}>
            {MK.t('New task')}
          </Button>
        }
      >
        {MK.t('Tasks')}
      </SectionLabel>
      <div className={clsx(headRow, COLS)}>
        {['name', 'project'].map((header) => (
          <span key={header} className={th}>
            {head(header)}
          </span>
        ))}
      </div>
      {templates?.map((template) => (
        <div key={template.id} className={clsx(row, COLS)} data-tt="row">
          <CommitInput
            label={MK.t('Name')}
            value={template.label}
            onCommit={(label) => save.mutateAsync({ ...template, label })}
            className={small}
          />
          <OptionSelect
            label={MK.t('Project')}
            value={template.assignmentId ?? ''}
            onChange={(value) => save.mutate({ ...template, assignmentId: value || null })}
            options={optionsFor(template)}
            className={small}
          />
          <Tooltip label={MK.t('Delete task')} delay="toolbar">
            <IconButton
              size="xs"
              onClick={() => remove.mutate(template.id)}
              aria-label={MK.t('Delete task')}
              icon={Trash2}
            />
          </Tooltip>
        </div>
      ))}
      {templates?.length === 0 && <div className={empty}>{MK.t('No tasks yet.')}</div>}
      <div className={hint}>
        {MK.t('A task is your own shortcut: a name and a project. Logging an hour copies both.')}
      </div>
      {creating && projects && <TaskModal name="" projects={projects} onClose={() => setCreating(false)} />}
    </div>
  );
}
