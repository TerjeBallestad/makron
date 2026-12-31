// App shell: login, company, sidebar, topbar, routing
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import TT, { preSessionLang } from '../i18n';
import { meQuery, projectsQuery, sessionKey } from '../server';
import type { Me } from '../server';
import type { Route } from '../types';
import { ChooseCompany } from './ChooseCompany';
import { Login } from './Login';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { page } from './views/page';

export function App() {
  const { data: me, failureCount } = useQuery(meQuery);
  // The server stores no language, so it is this browser's choice (DD-054).
  TT.lang = preSessionLang(localStorage.getItem('tt_lang'));

  // Undefined is "not known yet". A server that is down is not a logout.
  if (me === undefined)
    return failureCount > 0 ? (
      <p className="p-10 text-center text-body text-muted">{TT.t('Cannot reach the server. Trying again…')}</p>
    ) : null;
  if (me === null) return <Login />;
  if (me.companyId === null) return <ChooseCompany me={me} />;
  return <Frame key={sessionKey(me)} me={me} />;
}

function Frame({ me }: { me: Me }) {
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
      ? (projects?.find((project) => project.code === route.code)?.name ?? route.code)
      : TT.t(titles[route.view]);
  return (
    <div className="flex h-screen bg-app font-sans">
      <Sidebar me={me} route={route} setRoute={setRoute} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar title={title} />
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className={page}>
            <p className="text-body text-muted">{TT.t('This screen has not moved to the new server yet.')}</p>
          </div>
        </main>
      </div>
    </div>
  );
}
