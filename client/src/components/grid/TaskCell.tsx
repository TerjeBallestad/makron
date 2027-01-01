import React from 'react';
import { useQuery } from '@tanstack/react-query';
import MK from '../../i18n';
import { caretAtEnd } from './gridUtils';
import { clsx } from 'clsx';
import { projectClass } from '../../projectColor';
import type { Row } from '../../rows';
import { projectsQuery, templatesQuery } from '../../server';
import type { Project, Template } from '../../server';
import type { Timesheet } from '../../timesheet';
import { textCell } from './cells';
import { TaskModal } from '../TaskModal';
import type { RegisterCell, NavigateCell } from '../../types';

interface TaskCellProps {
  row: Row;
  sheet: Timesheet;
  reg: RegisterCell;
  nav: NavigateCell;
}

// One row of the task picker. The highlighted row adds bg-floating-hover; the others stay
// transparent.
const OPTION = 'flex cursor-pointer items-baseline gap-2 rounded-sm px-2 py-1.5';

const codeText = (projects: Project[], id: string | undefined) =>
  clsx('shrink-0 font-mono text-id', projectClass(projects, id ?? ''));

/** The code of the row's project and its label. */
export function TaskName({ row }: { row: Row }) {
  const projects = useQuery(projectsQuery).data ?? [];
  const projectId = row.projectId ?? projects.find((project) => project.assignmentId === row.assignmentId)?.id;
  return (
    <>
      {row.projectCode && <span className={codeText(projects, projectId)}>{row.projectCode}</span>}
      <span className="truncate text-body text-primary">{row.label}</span>
    </>
  );
}

// The cell shows the row's own label and project. The list searches the person's own task
// templates, and picking one copies its label and project onto the row. A template without a
// project gives the label only.
export function TaskCell({ row, sheet, reg, nav }: TaskCellProps) {
  const projects = useQuery(projectsQuery).data ?? [];
  const templates = useQuery(templatesQuery).data ?? [];
  const [editing, setEditing] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [highlight, setHighlight] = React.useState(0);
  const [creating, setCreating] = React.useState<string | null>(null);
  const projectOf = (assignmentId: string | null) =>
    projects.find((project) => assignmentId && project.assignmentId === assignmentId && !project.archived);
  const needle = query.trim().toLowerCase();
  const options = templates
    .map((template) => ({ template, project: projectOf(template.assignmentId) }))
    // A project that takes no more hours hides its templates.
    .filter(({ template, project }) => project || !template.assignmentId)
    .filter(({ template, project }) =>
      [template.label, project?.code, project?.name, project?.clientName].join(' ').toLowerCase().includes(needle),
    );
  const canCreate = needle !== '' && !options.some(({ template }) => template.label.toLowerCase() === needle);
  const total = options.length + (canCreate ? 1 : 0);
  const stamp = ({ label, assignmentId }: Template) =>
    void sheet
      .change(row, { label, ...(assignmentId && { assignmentId, projectCode: projectOf(assignmentId)?.code }) })
      .catch(() => {});
  const pick = (i: number) => {
    if (i < options.length) stamp(options[i].template);
    else if (canCreate) setCreating(query.trim());
    setEditing(false);
    setQuery('');
  };
  const display = row.label || row.projectCode || '';
  return (
    <div className="relative min-w-0">
      <input
        ref={reg(row.key, 1)}
        aria-label={MK.t('task')}
        spellCheck={false}
        value={editing ? query : display}
        placeholder={editing ? MK.t('search or create task…') : MK.t('task…')}
        onFocus={(ev) => {
          setEditing(true);
          setQuery('');
          setHighlight(0);
        }}
        onBlur={() => {
          setEditing(false);
          setQuery('');
        }}
        onChange={(ev) => {
          setQuery(ev.target.value);
          setHighlight(0);
        }}
        onKeyDown={(ev) => {
          if (editing && (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && total > 0) {
            ev.preventDefault();
            setHighlight((h) => (h + (ev.key === 'ArrowDown' ? 1 : total - 1)) % total);
            return;
          }
          if (ev.key === 'Enter') {
            ev.preventDefault();
            if (total > 0) pick(highlight);
            nav(row.key, 1, 'right');
          } else if (ev.key === 'Escape') {
            setEditing(false);
            setQuery('');
            ev.currentTarget.blur();
          } else if (ev.key === 'ArrowLeft' && (editing ? query : display) === '') {
            ev.preventDefault();
            nav(row.key, 1, 'left');
          } else if (ev.key === 'ArrowRight' && caretAtEnd(ev.currentTarget)) {
            ev.preventDefault();
            nav(row.key, 1, 'right');
          }
        }}
        className={textCell('text-item', display && !editing ? 'text-transparent' : 'text-secondary')}
      />
      {!editing && display && (
        // The project code and task name, drawn over the input, whose own text is transparent.
        <span className="pointer-events-none absolute top-1/2 inset-x-2 flex -translate-y-1/2 items-baseline gap-1.75 bg-transparent">
          <TaskName row={row} />
        </span>
      )}
      {editing && total > 0 && (
        // BOB GAP (PLAN-002 rule): Bob has no combobox, so the task picker is a floating surface
        // drawn from Bob's classes, as Bob's Select list is (DD-039).
        <div className="surface-floating absolute top-full left-0 z-50 mt-1 max-h-60 w-80 overflow-y-auto rounded-xl border border-strong p-1 shadow-floating">
          {options.map(({ template, project }, i) => (
            <div
              key={template.id}
              onMouseDown={(ev) => {
                ev.preventDefault();
                pick(i);
                nav(row.key, 1, 'right');
              }}
              onMouseEnter={() => setHighlight(i)}
              className={clsx(OPTION, i === highlight && 'bg-floating-hover')}
            >
              {project && <span className={codeText(projects, project.id)}>{project.code}</span>}
              <span className="min-w-0 truncate text-body text-primary">{template.label}</span>
              {project?.clientName && (
                <span className="ml-auto shrink-0 text-tiny text-muted">{project.clientName}</span>
              )}
            </div>
          ))}
          {canCreate && (
            <div
              onMouseDown={(ev) => {
                ev.preventDefault();
                pick(options.length);
              }}
              onMouseEnter={() => setHighlight(options.length)}
              className={clsx(
                OPTION,
                highlight === options.length && 'bg-floating-hover',
                options.length > 0 && 'border-t border-subtle',
              )}
            >
              <span className="font-mono text-caption text-accent">+</span>
              <span className="text-body text-accent">{MK.t('create task') + ' “' + query.trim() + '”'}</span>
            </div>
          )}
        </div>
      )}
      {creating !== null && (
        <TaskModal name={creating} projects={projects} onCreated={stamp} onClose={() => setCreating(null)} />
      )}
    </div>
  );
}
