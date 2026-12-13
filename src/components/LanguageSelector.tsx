import React from 'react';
import { Globe } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import type { LanguagePreference } from '../types/vault';

interface LanguageSelectorProps {
  compact?: boolean;
  id?: string;
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  compact = false,
  id = 'language-select',
}) => {
  const { preference, setLanguage, t } = useI18n();

  if (compact) {
    return (
      <div className="language-selector-compact">
        <Globe size={14} aria-hidden="true" />
        <select
          id={id}
          className="select language-select-compact"
          aria-label={t('language.ariaLabel')}
          value={preference}
          onChange={(e) => void setLanguage(e.target.value as LanguagePreference)}
        >
          <option value="system">{t('language.system')}</option>
          <option value="en">{t('language.en')}</option>
          <option value="es">{t('language.es')}</option>
          <option value="it">{t('language.it')}</option>
        </select>
      </div>
    );
  }

  return (
    <div className="field-group">
      <label className="field-label" htmlFor={id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <Globe size={13} aria-hidden="true" />
        <span>{t('language.label')}</span>
      </label>
      <select
        id={id}
        className="select"
        value={preference}
        onChange={(e) => void setLanguage(e.target.value as LanguagePreference)}
      >
        <option value="system">{t('language.system')}</option>
        <option value="en">{t('language.en')}</option>
        <option value="es">{t('language.es')}</option>
        <option value="it">{t('language.it')}</option>
      </select>
    </div>
  );
};
