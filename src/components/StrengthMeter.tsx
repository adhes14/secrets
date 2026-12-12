import React from 'react';
import { evaluateEntropyReport, evaluatePasswordStrength } from '../generator/passwordGenerator';
import { formatCrackTimeLocalized, translateStrengthLabel } from '../i18n';
import { useI18n } from '../i18n/I18nContext';

interface StrengthMeterProps {
  password: string;
  entropyOverride?: number;
}

export const StrengthMeter: React.FC<StrengthMeterProps> = ({ password, entropyOverride }) => {
  const { t, language } = useI18n();
  const report =
    entropyOverride !== undefined
      ? evaluateEntropyReport(entropyOverride)
      : evaluatePasswordStrength(password);
  const entropyBits = entropyOverride ?? report.entropyBits;

  const activeBars = password.length === 0 && entropyOverride === undefined ? 0 : report.score + 1;
  const label =
    password || entropyOverride
      ? translateStrengthLabel(report.score, language)
      : t('strength.none');
  const crackTime = formatCrackTimeLocalized(entropyBits, language);

  return (
    <div className="strength-meter" aria-live="polite">
      <div className="strength-bars" aria-hidden="true">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className={`strength-bar ${idx < activeBars ? `score-${report.score}` : ''}`}
          />
        ))}
      </div>
      <div className="strength-meta">
        <span>
          {t('strength.label')} <strong>{label}</strong>
        </span>
        <span>
          {t('strength.bits', { bits: entropyBits })}
          {entropyBits > 0 ? ` · ${crackTime}` : ''}
        </span>
      </div>
    </div>
  );
};
