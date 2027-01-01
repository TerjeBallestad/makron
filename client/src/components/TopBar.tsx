import React from 'react';
import { useQuery } from '@tanstack/react-query';
import MK from '../i18n';
import { StatusDot, Button } from '@terjeballestad/bob';
import { isRunning, minutesOf } from '../rows';
import type { OwnRows } from '../rows';
import { sheetQuery } from '../server';
import { sumMinutes, useTick, useTimesheet } from '../timesheet';

/** The page's title, the running timer and today's hours. */
export function TopBar({ title, own }: { title: string; own: OwnRows }) {
  useTick();
  const today = MK.todayStr();
  const sheet = useTimesheet(own, today, today);
  // The timer shows here also when it started yesterday or runs in another company.
  const timer = useQuery(sheetQuery(today, today)).data?.timer;
  const running = timer ? own.timerRow(timer) : sheet.rows.find(isRunning);
  return (
    // BOB GAP: Bob's --topbar-h token has no Tailwind class, so the height reads the token.
    <header className="flex h-(--topbar-h) shrink-0 items-center gap-3 border-b border-(--bg-card) px-5">
      <span className="text-heading text-primary">{title}</span>
      <span className="ml-auto flex items-center gap-2.5">
        {running && (
          <span
            className="flex items-center gap-1.75 rounded-btn border border-green-9/25 bg-green-tint px-2.25 py-0.75"
            data-tt="running"
          >
            <StatusDot shape="live" />
            <span className="font-mono text-tiny text-green">
              {(running.projectCode || MK.t('timer')) + ' ' + MK.fmtDur(minutesOf(running))}
            </span>
            <Button variant="text" className="font-mono text-tiny text-muted" onClick={() => sheet.stop(running)}>
              {MK.t('stop')}
            </Button>
          </span>
        )}
        {sheet.loaded && (
          <span className="font-mono text-tiny text-muted" data-tt="today-hours">
            {MK.t('today') + ' '}
            <span className="text-secondary">{MK.fmtHours(sumMinutes(sheet.rows)) + MK.t('h')}</span>
          </span>
        )}
      </span>
    </header>
  );
}
