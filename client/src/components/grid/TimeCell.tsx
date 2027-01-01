import React from 'react';
import MK from '../../i18n';
import { formatTime, isRunning, parseTime } from '../../rows';
import type { Row } from '../../rows';
import type { Timesheet } from '../../timesheet';
import type { RegisterCell, NavigateCell } from '../../types';
import { useDraft } from '../useDraft';
import { caretAtEnd } from './gridUtils';
import { timeCell } from './cells';

interface TimeCellProps {
  row: Row;
  sheet: Timesheet;
  reg: RegisterCell;
  nav: NavigateCell;
}

export function TimeCell({ row, sheet, reg, nav }: TimeCellProps) {
  const draft = useDraft(formatTime(row), (text) => sheet.change(row, parseTime(text)!));
  const cancelled = React.useRef(false);
  const [err, setErr] = React.useState(false);
  /** False, and the cell says so, when the text is not a time. */
  const check = () => {
    const ok = !draft.changed || draft.text.trim() === '' || parseTime(draft.text) !== null;
    setErr(!ok);
    return ok;
  };
  return (
    <input
      ref={reg(row.key, 0)}
      aria-label={MK.t('time')}
      value={draft.text}
      spellCheck={false}
      onChange={(ev) => {
        draft.type(ev.target.value);
        setErr(false);
      }}
      onFocus={(ev) => ev.currentTarget.select()}
      // Leaving the cell saves it, whichever key or click it was.
      onBlur={() => {
        if (cancelled.current || draft.text.trim() === '') draft.drop();
        else if (check()) void draft.commit();
        cancelled.current = false;
      }}
      onKeyDown={(ev) => {
        if (ev.key === 'Enter') {
          if (check()) nav(row.key, 0, 'down');
        } else if (ev.key === 'Escape') {
          cancelled.current = true;
          setErr(false);
          ev.currentTarget.blur();
        } else if (ev.key === 'Tab' && !ev.shiftKey) {
          if (!check()) ev.preventDefault();
        } else if (ev.key === 'Backspace' && draft.text === '') {
          ev.preventDefault();
          sheet.remove(row);
        } else if (ev.key === 'ArrowDown') {
          ev.preventDefault();
          if (check()) nav(row.key, 0, 'down');
        } else if (ev.key === 'ArrowUp') {
          ev.preventDefault();
          if (check()) nav(row.key, 0, 'up');
        } else if (ev.key === 'ArrowRight' && caretAtEnd(ev.currentTarget)) {
          ev.preventDefault();
          if (check()) nav(row.key, 0, 'right');
        }
      }}
      className={timeCell(err, isRunning(row) ? 'text-green' : 'text-primary')}
    />
  );
}
