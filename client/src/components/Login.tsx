import React from 'react';
import TT from '../i18n';
import { Button, FormRow, Input } from '@terjeballestad/bob';
import { login, ServerError } from '../server';

/*
 * The welcome screens' glass card over the turtle picture. OnboardingCard draws the same chrome
 * a little darker and wider.
 *
 * See-through colours are Bob colours with Tailwind's opacity modifier (DD-038): gray-1 at
 * 28/72/94% in the scrim, gray-2 at 55% in the card, white at 10% in the border. The scrim is a
 * ::before layer under the card (isolate, -z-10), over the turtle picture.
 * The card's shadow is Bob's shadow-panel. BOB GAP (PLAN-002 rule): the brand's text shadow has
 * no Bob class, so it keeps its value.
 * The card's width, min(360px, 92vw), and the turtle picture are this screen's own layout and art.
 */
export function Login() {
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const submit = () => {
    if (!email || !password || busy) return;
    setBusy(true);
    setErr(null);
    // On success the session appears, and this screen goes away with it.
    login(email, password).catch((e: Error) => {
      setErr(
        e instanceof ServerError
          ? TT.t(e.status === 401 ? 'Wrong email or password' : e.message)
          : TT.t('Cannot reach the server. Try again.'),
      );
      setBusy(false);
    });
  };
  return (
    <div className="relative isolate flex min-h-screen items-center justify-center bg-app bg-[url(/turtle-bg.jpg)] bg-cover bg-center bg-no-repeat font-sans before:absolute before:inset-0 before:-z-10 before:bg-radial-[130%_100%_at_50%_38%] before:from-gray-1/28 before:via-gray-1/72 before:via-62% before:to-gray-1/94 before:to-100%">
      <div
        className="w-[min(360px,92vw)] rounded-xl border border-white/10 bg-gray-2/55 px-6.5 py-7.5 shadow-panel backdrop-blur-lg backdrop-saturate-115"
        onKeyDown={(ev) => {
          if (ev.key === 'Enter') submit();
        }}
      >
        <div className="mb-6 flex items-center justify-center">
          <span className="text-display text-primary [text-shadow:0_1px_10px_var(--black-a55)]">Makron</span>
        </div>
        <FormRow label={TT.t('Email')}>
          <Input autoFocus={true} value={email} onChange={(e) => setEmail(e.target.value)} spellCheck={false} />
        </FormRow>
        <FormRow label={TT.t('Password')}>
          <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </FormRow>
        {err && <div className="mt-0.5 mb-2 text-caption text-danger">{err}</div>}
        <Button variant="primary" onClick={submit} disabled={!email || !password || busy} className="mt-1.5 w-full">
          {busy ? TT.t('Signing in…') : TT.t('Sign in')}
        </Button>
      </div>
    </div>
  );
}
