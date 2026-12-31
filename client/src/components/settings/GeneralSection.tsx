import React from 'react';
import MK, { setLanguage } from '../../i18n';
import { SectionLabel } from '@terjeballestad/bob';
import { OptionSelect } from '../OptionSelect';
import { clsx } from 'clsx';
import { label, section, sectionLabel, small } from './section';

export function GeneralSection() {
  return (
    <div className={section} data-tt="settings-general">
      <SectionLabel className={sectionLabel}>{MK.t('General')}</SectionLabel>
      <div className="flex items-center gap-2.5">
        <span className={label}>{MK.t('Language')}</span>
        <OptionSelect
          label={MK.t('Language')}
          value={MK.lang}
          onChange={setLanguage}
          options={[
            { value: 'en', label: 'English' },
            { value: 'no', label: 'Norsk' },
          ]}
          className={clsx(small, 'w-30')}
        />
      </div>
    </div>
  );
}
