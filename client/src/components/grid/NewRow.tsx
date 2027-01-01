import React from 'react';
import MK from '../../i18n';
import { parseTime } from '../../rows';
import type { Timesheet } from '../../timesheet';
import type { RegisterCell, NavigateCell } from '../../types';
import { gridRow, timeCell } from './cells';

interface NewRowProps {
  date: string;
  sheet: Timesheet;
  reg: RegisterCell;
  nav: NavigateCell;
  focusLater: (key: string) => void;
  empty: boolean;
}

export function NewRow({ date, sheet, reg, nav, focusLater, empty }: NewRowProps) {
  const [draft, setDraft] = React.useState('');
  const [err, setErr] = React.useState(false);
  const commit = () => {
    if (!draft.trim()) return;
    const time = parseTime(draft);
    if (!time) return setErr(true);
    setDraft('');
    setErr(false);
    focusLater(sheet.add(date, time) + ':1');
  };
  return (
    <div className={gridRow}>
      <input
        ref={reg('new', 0)}
        aria-label={MK.t('New row')}
        value={draft}
        spellCheck={false}
        placeholder={empty ? '12:00-13:00 · 5h…' : MK.t('+ add')}
        onChange={(ev) => {
          setDraft(ev.target.value);
          setErr(false);
        }}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter') {
            commit();
          } else if (ev.key === 'Tab' && !ev.shiftKey && draft.trim()) {
            ev.preventDefault();
            commit();
          } else if (ev.key === 'Escape') {
            setDraft('');
            setErr(false);
          } else if (ev.key === 'ArrowUp') {
            ev.preventDefault();
            nav('new', 0, 'up');
          }
        }}
        onBlur={commit}
        className={timeCell(err, 'text-primary')}
      />
      <span className="col-start-2 -col-end-1 px-2.25 text-caption text-muted">
        {err ? MK.t('unrecognized — try 12:00-13:00, 12:30→ or 1h30m') : ''}
      </span>
    </div>
  );
}
