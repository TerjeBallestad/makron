import React from 'react';
import { useQuery } from '@tanstack/react-query';
import MK, { head } from '../../i18n';
import { SectionLabel, Button } from '@terjeballestad/bob';
import { clsx } from 'clsx';
import { projectClass } from '../../projectColor';
import { useSave } from '../../save';
import { clientsQuery, editClient, editProject, projectsQuery } from '../../server';
import { toast } from '../../toast';
import { code, hint, label, row, section, sectionLabel, th } from './section';

const COLS = 'grid-cols-[130px_1fr_70px_auto]';

/** Archived clients and projects, each with a way back. */
export function ArchiveSection() {
  const allProjects = useQuery(projectsQuery).data ?? [];
  const projects = allProjects.filter((project) => project.archived);
  const clients = (useQuery(clientsQuery).data ?? []).filter((client) => client.archived);
  const restoreProject = useSave((id: string) => editProject(id, { archived: false }));
  const restoreClient = useSave((id: string) => editClient(id, { archived: false }));
  if (clients.length === 0 && projects.length === 0) return null;
  return (
    <div className={section} data-tt="settings-archive">
      <SectionLabel className={sectionLabel}>{MK.t('Archived')}</SectionLabel>
      {projects.map((project) => (
        <div key={project.id} className={clsx(row, COLS)}>
          <span className={clsx(code, projectClass(allProjects, project.id))}>{project.code}</span>
          <span className={label}>{project.name}</span>
          <span className={th}>{head('project')}</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              restoreProject.mutate(project.id, {
                // The code can be new: another project may have taken the old one.
                onSuccess: (back) => toast(back.code + ' ' + MK.t('restored')),
              })
            }
          >
            {MK.t('Restore')}
          </Button>
        </div>
      ))}
      {clients.map((client) => (
        <div key={client.id} className={clsx(row, COLS)}>
          <span></span>
          <span className={label}>{client.name}</span>
          <span className={th}>{head('client')}</span>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => restoreClient.mutate(client.id, { onSuccess: () => toast(MK.t('Client restored')) })}
          >
            {MK.t('Restore')}
          </Button>
        </div>
      ))}
      <div className={hint}>
        {MK.t('Archived clients and projects stay in old reports and invoices. They are only hidden from new work.')}
      </div>
    </div>
  );
}
