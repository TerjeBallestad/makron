import React from 'react';
import TT from '../i18n';
import { NavRow, SectionLabel, StatusDot, Chip, Button, Icon } from '@terjeballestad/bob';
import { Box, CalendarDays, ChartColumn, ClipboardCheck, LogOut, ReceiptText, Settings, Sun } from 'lucide-react';
import { clsx } from 'clsx';
import { projectText } from '../projectColor';
import type { AppState, Entry } from '../../../shared/types';
import type { UiActions, Route, SetRoute } from '../types';

interface SidebarProps {
  state: AppState;
  route: Route;
  setRoute: SetRoute;
  ui: UiActions;
  running: Entry | undefined;
  todayEntries: Entry[];
  admin: boolean;
  /** SB-025: count of segments awaiting approval, badged on the Review nav item (null = unknown) */
  reviewPending: number | null;
  syncLabel: string;
  /** The sync dot's fill class: bg-green, or bg-orange-9 while offline. */
  syncDot: string;
}

export function Sidebar({
  state,
  route,
  setRoute,
  ui,
  running,
  todayEntries,
  admin,
  reviewPending,
  syncLabel,
  syncDot,
}: SidebarProps) {
  return (
    // BOB GAP: Bob's --sidebar-w token has no Tailwind class, so the width reads the token.
    <aside className="flex w-(--sidebar-w) shrink-0 flex-col border-r border-subtle bg-sidebar px-2.5 pt-3.5 pb-3">
      <div className="mb-4 flex items-center gap-2.25 px-2.5">
        <span className="size-5 shrink-0 rounded-chip bg-[url(/turtle-64.png)] bg-cover bg-center bg-no-repeat"></span>
        <span className="text-heading text-primary">Makron</span>
      </div>
      <nav className="flex flex-col gap-px">
        <NavRow
          label={TT.t('Today')}
          count={todayEntries.length || null}
          active={route.view === 'today'}
          onClick={() => setRoute({ view: 'today' })}
          // A running timer: Bob's live shape takes the icon's place, at the status size (14px) in the
          // 16px slot. Inside the label it was clipped by the label's overflow.
          icon={
            running ? (
              <span className="flex size-4 items-center justify-center" data-tt="nav-timer">
                <StatusDot shape="live" />
              </span>
            ) : (
              Sun
            )
          }
        />
        <NavRow
          label={TT.t('This week')}
          active={route.view === 'week'}
          onClick={() => setRoute({ view: 'week' })}
          icon={CalendarDays}
        />
        <NavRow
          label={TT.t('Reports')}
          active={route.view === 'reports'}
          onClick={() => setRoute({ view: 'reports' })}
          icon={ChartColumn}
        />
        {admin && (
          <NavRow
            label={TT.t('Invoice')}
            active={route.view === 'invoice'}
            onClick={() => setRoute({ view: 'invoice' })}
            icon={ReceiptText}
          />
        )}
        {admin && (
          <NavRow
            label={TT.t('Review')}
            count={reviewPending || null}
            active={route.view === 'review'}
            onClick={() => setRoute({ view: 'review' })}
            icon={ClipboardCheck}
          />
        )}
      </nav>
      <SectionLabel className="mx-2.5 mt-4.5 mb-2">{TT.t('Projects')}</SectionLabel>
      <nav className="flex min-h-0 flex-col gap-px overflow-y-auto">
        {state.projects.map((project) => (
          <NavRow
            key={project.code}
            label={project.name}
            count={(() => {
              const count = state.entries.filter((entry) => TT.entryProjectCode(state, entry) === project.code).length;
              return count || null;
            })()}
            active={route.view === 'project' && route.code === project.code}
            onClick={() => setRoute({ view: 'project', code: project.code })}
            // A project's mark is its icon in the project's colour, as a kind icon carries its kind's
            // colour (DD-042). Every other nav icon takes the label's colour.
            icon={<Icon icon={Box} size="md" className={projectText(state, project.code)} />}
          />
        ))}
      </nav>
      <div className="mt-auto flex flex-col gap-px">
        <NavRow
          label={TT.t('Settings')}
          active={route.view === 'settings'}
          onClick={() => setRoute({ view: 'settings' })}
          icon={Settings}
        />
        {/* SB-134: a stable anchor for the browser rung. Utility class names do not name the
            element, and the claim under test here is a NEGATIVE one — that this line claims no
            file it does not write — which cannot be located by the text it must not contain. */}
        <div className="flex items-center gap-1.75 px-2.5 pt-2 pb-0.5" data-tt="sync-status">
          <span className={clsx('size-1.5 rounded-full', syncDot)}></span>
          <span className="font-mono text-tiny text-muted">{syncLabel}</span>
        </div>
        <div className="flex items-center gap-1.75 px-2.5 pt-1">
          <span className="flex-1 truncate text-caption text-muted">{state.user.name}</span>
          <Chip mono={true} tone={admin ? 'green' : 'neutral'} className="shrink-0">
            {TT.t(state.user.role)}
          </Chip>
          <Button variant="ghost" size="xs" icon={LogOut} onClick={ui.logout} className="shrink-0">
            {TT.t('Sign out')}
          </Button>
        </div>
      </div>
    </aside>
  );
}
