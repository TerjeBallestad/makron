import React from 'react';
import MK from '../../i18n';
import { Chip } from '@terjeballestad/bob';
import { clsx } from 'clsx';
import type { OwnRows } from '../../rows';
import { useTick, useTimesheet } from '../../timesheet';
import { TimeGrid } from '../grid/TimeGrid';
import { GridFooter } from '../grid/GridFooter';
import { SyntaxHint } from '../grid/SyntaxHint';
import { headerRow, page, pageTitle, subtle } from './page';

export function TodayView({ own, admin }: { own: OwnRows; admin: boolean }) {
  useTick();
  const date = MK.todayStr();
  const sheet = useTimesheet(own, date, date);
  return (
    <div className={page}>
      <div className={clsx(headerRow, 'items-baseline')}>
        <h1 className={pageTitle}>{MK.t('Today')}</h1>
        <span className={subtle}>{MK.fmtDayLong(date)}</span>
        <Chip mono={true} className="ml-auto">
          {MK.t('week') + ' ' + MK.isoWeek(date).week}
        </Chip>
      </div>
      {sheet.loaded && (
        <>
          <TimeGrid key={date} date={date} sheet={sheet} admin={admin} />
          <GridFooter rows={sheet.rows} admin={admin} />
        </>
      )}
      <SyntaxHint />
    </div>
  );
}
