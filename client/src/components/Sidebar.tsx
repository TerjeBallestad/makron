import React from 'react';
import MK from '../i18n';
import { NavRow, SectionLabel, Chip, Button, Icon } from '@terjeballestad/bob';
import { Box, CalendarDays, ChartColumn, ClipboardCheck, LogOut, ReceiptText, Settings, Sun } from 'lucide-react';
import { clsx } from 'clsx';
import { projectClass } from '../projectColor';
import { useIsMutating, useMutation, useQuery } from '@tanstack/react-query';
import { chooseCompany, logout, projectsQuery, waitingQuery } from '../server';
import type { Me } from '../server';
import { messageOf } from '../save';
import { toast } from '../toast';
import type { Route, SetRoute } from '../types';
import { OptionSelect } from './OptionSelect';

interface SidebarProps {
  me: Me;
  route: Route;
  setRoute: SetRoute;
}

export function Sidebar({ me, route, setRoute }: SidebarProps) {
  const admin = me.role === 'admin';
  const projects = useQuery(projectsQuery);
  // The admin's list has the archived projects too, for Settings.
  const active = (projects.data ?? []).filter((project) => !project.archived);
  const waiting = useQuery({ ...waitingQuery, enabled: admin }).data;
  const saving = useIsMutating() > 0;
  const offline = projects.isPaused || (projects.isFetching && projects.failureCount > 0);
  const onError = (err: Error) => toast(messageOf(err));
  const choose = useMutation({ mutationFn: chooseCompany, onError });
  const leave = useMutation({ mutationFn: logout, onError });
  return (
    // BOB GAP: Bob's --sidebar-w token has no Tailwind class, so the width reads the token.
    <aside className="flex w-(--sidebar-w) shrink-0 flex-col border-r border-subtle bg-sidebar px-2.5 pt-3.5 pb-3">
      <div className="mb-4 flex items-center gap-2.25 px-2.5">
        <span className="size-5 shrink-0 rounded-chip bg-[url(/turtle-64.png)] bg-cover bg-center bg-no-repeat"></span>
        <span className="text-heading text-primary">Makron</span>
      </div>
      <nav className="flex flex-col gap-px">
        <NavRow
          label={MK.t('Today')}
          active={route.view === 'today'}
          onClick={() => setRoute({ view: 'today' })}
          icon={Sun}
        />
        <NavRow
          label={MK.t('This week')}
          active={route.view === 'week'}
          onClick={() => setRoute({ view: 'week' })}
          icon={CalendarDays}
        />
        <NavRow
          label={MK.t('Reports')}
          active={route.view === 'reports'}
          onClick={() => setRoute({ view: 'reports' })}
          icon={ChartColumn}
        />
        {admin && (
          <NavRow
            label={MK.t('Invoice')}
            active={route.view === 'invoice'}
            onClick={() => setRoute({ view: 'invoice' })}
            icon={ReceiptText}
          />
        )}
        {admin && (
          <NavRow
            label={MK.t('Review')}
            count={waiting?.length || null}
            active={route.view === 'review'}
            onClick={() => setRoute({ view: 'review' })}
            icon={ClipboardCheck}
          />
        )}
      </nav>
      <SectionLabel className="mx-2.5 mt-4.5 mb-2">{MK.t('Projects')}</SectionLabel>
      <nav className="flex min-h-0 flex-col gap-px overflow-y-auto" data-tt="projects">
        {projects.data && active.length === 0 && (
          <span className="px-2.5 text-caption text-muted">{MK.t('No projects yet')}</span>
        )}
        {active.map((project) => (
          <NavRow
            key={project.id}
            label={project.name}
            active={route.view === 'project' && route.id === project.id}
            onClick={() => setRoute({ view: 'project', id: project.id })}
            // A project's mark is its icon in the project's colour, as a kind icon carries its kind's
            // colour (DD-042). Every other nav icon takes the label's colour.
            icon={<Icon icon={Box} size="md" className={projectClass(projects.data ?? [], project.id)} />}
          />
        ))}
      </nav>
      <div className="mt-auto flex flex-col gap-px">
        <NavRow
          label={MK.t('Settings')}
          active={route.view === 'settings'}
          onClick={() => setRoute({ view: 'settings' })}
          icon={Settings}
        />
        {/* SB-134: this line may only claim what is really happening. */}
        <div className="flex items-center gap-1.75 px-2.5 pt-2 pb-0.5" data-tt="sync-status">
          <span className={clsx('size-1.5 rounded-full', offline ? 'bg-orange-9' : 'bg-green')}></span>
          <span className="font-mono text-tiny text-muted">
            {MK.t(offline ? 'offline — retrying' : saving ? 'saving…' : 'synced')}
          </span>
        </div>
        {me.companies.length > 1 ? (
          <OptionSelect
            label={MK.t('Company')}
            value={me.companyId ?? ''}
            options={me.companies.map((company) => ({ value: company.id, label: company.name }))}
            onChange={(id) => choose.mutate(id)}
          />
        ) : (
          <span className="truncate px-2.5 pt-1 text-caption text-secondary">{me.companies[0]?.name}</span>
        )}
        <div className="flex items-center gap-1.75 px-2.5 pt-1">
          <span className="flex-1 truncate text-caption text-muted">{me.name}</span>
          <Chip mono={true} tone={admin ? 'green' : 'neutral'} className="shrink-0">
            {MK.t(me.role ?? 'employee')}
          </Chip>
          <Button variant="ghost" size="xs" icon={LogOut} onClick={() => leave.mutate()} className="shrink-0">
            {MK.t('Sign out')}
          </Button>
        </div>
      </div>
    </aside>
  );
}
