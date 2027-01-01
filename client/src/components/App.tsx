// App shell: login, company, sidebar, topbar, routing
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import MK, { language, onLanguage } from '../i18n';
import { meQuery, projectsQuery, sessionKey } from '../server';
import type { Me } from '../server';
import { OwnRows } from '../rows';
import type { Route } from '../types';
import { ChooseCompany } from './ChooseCompany';
import { Login } from './Login';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { SettingsView } from './settings/SettingsView';
import { InvoiceView } from './views/InvoiceView';
import { ProjectPage } from './views/ProjectPage';
import { ReportsView } from './views/ReportsView';
import { ReviewView } from './views/ReviewView';
import { TodayView } from './views/TodayView';
import { WeekView } from './views/WeekView';

export function App() {
  const { data: me, failureCount } = useQuery(meQuery);
  MK.lang = React.useSyncExternalStore(onLanguage, language);

  // Undefined is "not known yet". A server that is down is not a logout.
  if (me === undefined)
    return failureCount > 0 ? (
      <p className="p-10 text-center text-body text-muted">{MK.t('Cannot reach the server. Trying again…')}</p>
    ) : null;
  if (me === null) return <Login />;
  if (me.companyId === null) return <ChooseCompany me={me} />;
  return <Frame key={sessionKey(me)} me={me} companyId={me.companyId} />;
}

function Frame({ me, companyId }: { me: Me; companyId: string }) {
  const admin = me.role === 'admin';
  // Drafts belong to one person in one company.
  const [own] = React.useState(() => new OwnRows(`mk_drafts_${me.id}_${companyId}`, companyId));
  const [route, setRoute] = React.useState<Route>({ view: 'today' });
  const { data: projects } = useQuery(projectsQuery);
  const titles = {
    today: 'Today',
    week: 'This week',
    reports: 'Reports',
    invoice: 'Invoice',
    review: 'Review',
    settings: 'Settings',
  };
  const title =
    route.view === 'project'
      ? (projects?.find((project) => project.id === route.id)?.name ?? '')
      : MK.t(titles[route.view]);
  return (
    <div className="surface-app flex h-screen overflow-hidden font-sans">
      <Sidebar me={me} route={route} setRoute={setRoute} />
      {/* The content sits on a rounded panel, inset in the darker frame, as in pm-board. */}
      <div
        className="surface-panel my-(--panel-inset) mr-(--panel-inset) flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-(--bg-card)"
        data-tt="panel"
      >
        <TopBar title={title} own={own} />
        <main className="min-h-0 flex-1 overflow-y-auto">
          {route.view === 'today' ? (
            <TodayView own={own} admin={admin} />
          ) : route.view === 'week' ? (
            <WeekView own={own} admin={admin} />
          ) : route.view === 'reports' ? (
            <ReportsView admin={admin} />
          ) : route.view === 'invoice' ? (
            <InvoiceView />
          ) : route.view === 'review' ? (
            <ReviewView me={me} />
          ) : route.view === 'project' ? (
            <ProjectPage key={route.id} id={route.id} admin={admin} />
          ) : (
            <SettingsView me={me} />
          )}
        </main>
      </div>
    </div>
  );
}
