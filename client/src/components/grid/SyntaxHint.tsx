import React from 'react';
import MK from '../../i18n';
import { Kbd } from '@terjeballestad/bob';

export function SyntaxHint() {
  // Kbd's public API is style-only (frozen), so the 2px inline-key spacing lives on a
  // wrapping span class rather than a Kbd prop — the bare Enter/⌫ keys stay marginless.
  const k = (s: string) => (
    <span className="mx-0.5">
      <Kbd>{s}</Kbd>
    </span>
  );
  return (
    <div className="mt-3.5 text-note text-muted">
      {MK.t('time formats — ')}
      {k('12:00-13:00')}
      {' ' + MK.t('range') + ' · '}
      {k('12:30→')}
      {' ' + MK.t('running timer') + ' · '}
      {k('5h')} {k('1h30m')} {k('45m')}
      {' ' + MK.t('duration.') + ' '}
      {MK.t('Overnight ranges roll to the next day. ')}
      <Kbd>Enter</Kbd>
      {' ' + MK.t('adds') + ' · '}
      <Kbd>⌫</Kbd>
      {' ' + MK.t('on empty deletes.')}
    </div>
  );
}
