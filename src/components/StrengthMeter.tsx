import React from 'react';
import { evaluatePasswordStrength } from '../generator/passwordGenerator';

interface StrengthMeterProps {
  password: string;
  entropyOverride?: number;
}

export const StrengthMeter: React.FC<StrengthMeterProps> = ({ password, entropyOverride }) => {
  const report = evaluatePasswordStrength(password);
  const entropyBits = entropyOverride ?? report.entropyBits;

  const activeBars = password.length === 0 && entropyOverride === undefined ? 0 : report.score + 1;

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
          Strength: <strong>{password || entropyOverride ? report.label : 'None'}</strong>
        </span>
        <span>
          {entropyBits} bits{entropyBits > 0 ? ` · ${report.crackTimeEstimate}` : ''}
        </span>
      </div>
    </div>
  );
};
