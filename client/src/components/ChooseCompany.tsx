import React from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button } from '@terjeballestad/bob';
import TT from '../i18n';
import { chooseCompany, logout } from '../server';
import type { Me } from '../server';
import { OnboardingCard } from './OnboardingCard';

/** Between the login and the app, for somebody who works in more than one company. */
export function ChooseCompany({ me }: { me: Me }) {
  const choose = useMutation({ mutationFn: chooseCompany });
  const leave = useMutation({ mutationFn: logout });
  const err = choose.error ?? leave.error;
  return (
    <OnboardingCard question={TT.t('Which company are you working in?')} tag="choose-company">
      <div className="flex flex-col gap-2">
        {me.companies.map((company) => (
          <Button
            key={company.id}
            variant="secondary"
            className="w-full"
            disabled={choose.isPending}
            onClick={() => choose.mutate(company.id)}
          >
            {company.name}
          </Button>
        ))}
        {err && <div className="text-caption text-danger">{TT.t(err.message)}</div>}
        <Button variant="ghost" size="sm" className="mt-2 self-center" onClick={() => leave.mutate()}>
          {TT.t('Sign out')}
        </Button>
      </div>
    </OnboardingCard>
  );
}
