// Self-service password change — every role gets this (SB-010).
import React from 'react';
import MK from '../../i18n';
import { SectionLabel, Button, Input } from '@terjeballestad/bob';
import { errLine, section, sectionLabel, small } from './section';
import { messageOf, useSave } from '../../save';
import { changePassword } from '../../server';
import { toast } from '../../toast';

export function PasswordSection() {
  const [current, setCurrent] = React.useState('');
  const [next, setNext] = React.useState('');
  const [confirm, setConfirm] = React.useState('');
  const change = useSave(() => changePassword(current, next), { quiet: true });
  const mismatch = confirm.length > 0 && next !== confirm;
  const ready = !!current && !!next && next === confirm && !change.isPending;
  const submit = () => {
    if (!ready) return;
    change.mutate(undefined, {
      onSuccess: () => {
        setCurrent('');
        setNext('');
        setConfirm('');
        toast(MK.t('Password changed'));
      },
    });
  };
  return (
    <div className={section} data-tt="settings-password">
      <SectionLabel className={sectionLabel}>{MK.t('Password')}</SectionLabel>
      <div
        className="grid grid-cols-[1fr_1fr_1fr_auto] items-center gap-2"
        onKeyDown={(ev) => {
          if (ev.key === 'Enter') submit();
        }}
      >
        <Input
          type="password"
          autoComplete="current-password"
          placeholder={MK.t('Current password')}
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          className={small}
        />
        <Input
          type="password"
          autoComplete="new-password"
          placeholder={MK.t('New password')}
          value={next}
          onChange={(e) => setNext(e.target.value)}
          className={small}
        />
        {/* aria-invalid gives Bob's Input its invalid border (border-invalid), and tells a screen
            reader the two passwords do not match. */}
        <Input
          type="password"
          autoComplete="new-password"
          placeholder={MK.t('Repeat new password')}
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className={small}
          aria-invalid={mismatch || undefined}
        />
        <Button variant="primary" size="sm" disabled={!ready} onClick={submit}>
          {MK.t('Change password')}
        </Button>
      </div>
      {mismatch && <div className={errLine}>{MK.t('The new passwords do not match')}</div>}
      {change.error && !mismatch && <div className={errLine}>{messageOf(change.error)}</div>}
    </div>
  );
}
