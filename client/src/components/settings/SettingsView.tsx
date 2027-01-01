// Settings: clients, projects, people and the archive for admins; tasks, password and language for all
import React from 'react';
import MK from '../../i18n';
import { clsx } from 'clsx';
import type { Me } from '../../server';
import { pageBox, pageTitle } from '../views/page';
import { ClientsSection } from './ClientsSection';
import { ProjectsSection } from './ProjectsSection';
import { ArchiveSection } from './ArchiveSection';
import { TasksSection } from './TasksSection';
import { UsersSection } from './UsersSection';
import { PasswordSection } from './PasswordSection';
import { GeneralSection } from './GeneralSection';

export function SettingsView({ me }: { me: Me }) {
  const admin = me.role === 'admin';
  return (
    <div className={clsx(pageBox, 'max-w-190')}>
      <h1 className={pageTitle}>{MK.t('Settings')}</h1>
      {admin && <ClientsSection />}
      {admin && <ProjectsSection />}
      {admin && <ArchiveSection />}
      <TasksSection />
      {admin && <UsersSection me={me} />}
      <PasswordSection />
      <GeneralSection />
    </div>
  );
}
