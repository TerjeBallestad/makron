import React from 'react';
import MK from '../../i18n';
import type { Row } from '../../rows';
import type { Timesheet } from '../../timesheet';
import type { RegisterCell, NavigateCell } from '../../types';
import { useDraft } from '../useDraft';
import { caretAtStart, caretAtEnd } from './gridUtils';
import { textCell } from './cells';

interface NoteCellProps {
  row: Row;
  sheet: Timesheet;
  reg: RegisterCell;
  nav: NavigateCell;
}

export function NoteCell({ row, sheet, reg, nav }: NoteCellProps) {
  const draft = useDraft(row.note, (note) => sheet.change(row, { note }));
  const cancelled = React.useRef(false);
  return (
    <input
      ref={reg(row.key, 2)}
      aria-label={MK.t('note')}
      spellCheck={false}
      value={draft.text}
      onChange={(ev) => draft.type(ev.target.value)}
      // Leaving the cell saves it, whichever key or click it was.
      onBlur={() => {
        if (cancelled.current) draft.drop();
        else void draft.commit();
        cancelled.current = false;
      }}
      onKeyDown={(ev) => {
        if (ev.key === 'Enter') {
          nav(row.key, 2, 'down');
        } else if (ev.key === 'Escape') {
          cancelled.current = true;
          ev.currentTarget.blur();
        } else if (ev.key === 'ArrowDown') {
          ev.preventDefault();
          nav(row.key, 2, 'down');
        } else if (ev.key === 'ArrowUp') {
          ev.preventDefault();
          nav(row.key, 2, 'up');
        } else if (ev.key === 'ArrowLeft' && caretAtStart(ev.currentTarget)) {
          ev.preventDefault();
          nav(row.key, 2, 'left');
        } else if (ev.key === 'ArrowRight' && caretAtEnd(ev.currentTarget)) {
          ev.preventDefault();
          nav(row.key, 2, 'right');
        }
      }}
      className={textCell('text-body text-secondary')}
    />
  );
}
