import React from 'react';
import { useQuery } from '@tanstack/react-query';
import MK, { head } from '../../i18n';
import { Chip, SectionLabel, Button, Input, Modal } from '@terjeballestad/bob';
import { KeyRound, Plus } from 'lucide-react';
import { clsx } from 'clsx';
import { messageOf, useSave } from '../../save';
import { activate, addMember, deactivate, membersQuery, setMemberPassword, setRole } from '../../server';
import type { Me, Member, Role } from '../../server';
import { toast } from '../../toast';
import { OptionSelect } from '../OptionSelect';
import { errLine, form, headRow, hint, row, section, sectionLabel, small, th } from './section';

const COLS = 'grid-cols-[1fr_1fr_120px_96px_100px]';
const roles = () => [
  { value: 'employee', label: MK.t('employee') },
  { value: 'admin', label: MK.t('admin') },
];

/** The people of the company. They are deactivated, never deleted (DD-037). */
export function UsersSection({ me }: { me: Me }) {
  const members = useQuery(membersQuery).data ?? [];
  const [adding, setAdding] = React.useState(false);
  const [reset, setReset] = React.useState<string | null>(null);
  const [leaving, setLeaving] = React.useState<Member | null>(null);
  const role = useSave((to: { id: string; role: Role }) => setRole(to.id, to.role));
  const stop = useSave(deactivate);
  const start = useSave(activate);
  const active = members.filter((member) => !member.deactivatedAt);
  const gone = members.filter((member) => member.deactivatedAt);
  return (
    <div className={section} data-tt="settings-users">
      <SectionLabel
        className={sectionLabel}
        action={
          <Button variant="ghost" size="sm" icon={Plus} onClick={() => setAdding(!adding)}>
            {MK.t('New user')}
          </Button>
        }
      >
        {MK.t('Users')}
      </SectionLabel>
      {adding && <NewUser onDone={() => setAdding(false)} />}
      <div className={clsx(headRow, COLS)}>
        {['name', 'Email', 'role'].map((header) => (
          <span key={header} className={th}>
            {head(header)}
          </span>
        ))}
      </div>
      {active.map((member) => (
        <React.Fragment key={member.id}>
          <div className={clsx(row, COLS)} data-tt="row">
            <span className="truncate text-body">{member.name}</span>
            <span className="truncate font-mono text-body text-secondary">{member.email}</span>
            {/* Your own role and password are not changed here: the password section below asks for
                the current one, and an admin who demotes themselves cannot undo it. */}
            {member.email === me.email ? (
              <Chip mono={true} tone="green" className="justify-self-start">
                {MK.t(member.role)}
              </Chip>
            ) : (
              <>
                <OptionSelect
                  label={head('role')}
                  value={member.role}
                  onChange={(value) => role.mutate({ id: member.id, role: value as Role })}
                  options={roles()}
                  className={small}
                />
                <Button
                  variant="secondary"
                  size="xs"
                  icon={KeyRound}
                  onClick={() => setReset(reset === member.id ? null : member.id)}
                >
                  {MK.t('password')}
                </Button>
                <Button variant="ghost" size="xs" onClick={() => setLeaving(member)}>
                  {MK.t('Deactivate')}
                </Button>
              </>
            )}
          </div>
          {reset === member.id && <NewPassword member={member} onDone={() => setReset(null)} />}
        </React.Fragment>
      ))}
      {gone.map((member) => (
        <div key={member.id} className={clsx(row, COLS)} data-tt="row">
          <span className="truncate text-body text-muted">{member.name}</span>
          <span className="truncate font-mono text-body text-muted">{member.email}</span>
          <Chip mono={true} className="justify-self-start">
            {MK.t('deactivated')}
          </Chip>
          <span></span>
          <Button variant="ghost" size="xs" onClick={() => start.mutate(member.id)}>
            {MK.t('Activate')}
          </Button>
        </div>
      ))}
      {leaving && (
        <Modal
          title={MK.t('Deactivate') + ' ' + leaving.name}
          onClose={() => setLeaving(null)}
          size="sm"
          footer={[
            <Button key="c" variant="ghost" size="sm" onClick={() => setLeaving(null)}>
              {MK.t('cancel')}
            </Button>,
            <Button
              key="s"
              variant="primary"
              size="sm"
              disabled={stop.isPending}
              onClick={() => stop.mutate(leaving.id, { onSettled: () => setLeaving(null) })}
            >
              {MK.t('Deactivate')}
            </Button>,
          ]}
        >
          <p className="text-body text-secondary">
            {leaving.name}{' '}
            {MK.t('can no longer log in to this company and is taken off every project. The hours stay.')}
          </p>
        </Modal>
      )}
    </div>
  );
}

function NewUser({ onDone }: { onDone: () => void }) {
  const [person, setPerson] = React.useState({ name: '', email: '', password: '', role: 'employee' as Role });
  const add = useSave(addMember, { quiet: true });
  const ready = !!person.email.trim() && !add.isPending;
  const submit = () => {
    if (ready) add.mutate(person, { onSuccess: onDone });
  };
  const field = (key: 'name' | 'email' | 'password') => ({
    value: person[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setPerson({ ...person, [key]: e.target.value }),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') submit();
    },
    className: small,
  });
  return (
    <div className="mb-2">
      <div className={clsx(form, 'grid-cols-[1fr_1fr_130px_120px_auto]')}>
        <Input autoFocus={true} placeholder={MK.t('Name')} {...field('name')} />
        <Input placeholder={MK.t('Email')} {...field('email')} />
        <Input type="password" autoComplete="new-password" placeholder={MK.t('Password')} {...field('password')} />
        <OptionSelect
          label={head('role')}
          value={person.role}
          onChange={(value) => setPerson({ ...person, role: value as Role })}
          options={roles()}
          className={small}
        />
        <Button variant="primary" size="sm" disabled={!ready} onClick={submit}>
          {MK.t('Add user')}
        </Button>
      </div>
      {add.error && <div className={errLine}>{messageOf(add.error)}</div>}
      <div className={hint}>
        {MK.t('Somebody who already has a login keeps their own name and password: write only the email.')}
      </div>
    </div>
  );
}

function NewPassword({ member, onDone }: { member: Member; onDone: () => void }) {
  const [password, setPassword] = React.useState('');
  const save = useSave(() => setMemberPassword(member.id, password), { quiet: true });
  const submit = () => {
    if (!password || save.isPending) return;
    save.mutate(undefined, {
      onSuccess: () => {
        toast(MK.t('Password updated'));
        onDone();
      },
    });
  };
  return (
    <div className="pb-2">
      <div className="grid grid-cols-[1fr_auto_auto] items-center gap-2">
        <Input
          type="password"
          autoComplete="new-password"
          autoFocus={true}
          placeholder={MK.t('New password for ') + member.email}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit();
          }}
          className={small}
        />
        <Button variant="primary" size="sm" disabled={!password || save.isPending} onClick={submit}>
          {MK.t('Set password')}
        </Button>
        <Button variant="ghost" size="sm" onClick={onDone}>
          {MK.t('cancel')}
        </Button>
      </div>
      {save.error && <div className={errLine}>{messageOf(save.error)}</div>}
    </div>
  );
}
