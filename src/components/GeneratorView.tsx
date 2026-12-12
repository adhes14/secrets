import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import {
  calculatePassphraseConfigEntropy,
  calculateRandomConfigEntropy,
  generatePassphrase,
  generateRandomPassword,
} from '../generator/passwordGenerator';
import { useI18n } from '../i18n/I18nContext';
import { useVault } from '../state/VaultContext';
import { DEFAULT_GENERATOR_SETTINGS } from '../types/vault';
import { StrengthMeter } from './StrengthMeter';

interface GeneratorViewProps {
  compact?: boolean;
  onUsePassword?: (generated: string) => void;
}

export const GeneratorView: React.FC<GeneratorViewProps> = ({ compact = false, onUsePassword }) => {
  const { vaultData, copySecret } = useVault();
  const { t } = useI18n();
  const initial = vaultData?.settings.generator ?? DEFAULT_GENERATOR_SETTINGS;

  const [mode, setMode] = useState<'random' | 'passphrase'>(initial.mode);
  const [length, setLength] = useState(initial.length);
  const [uppercase, setUppercase] = useState(initial.uppercase);
  const [lowercase, setLowercase] = useState(initial.lowercase);
  const [numbers, setNumbers] = useState(initial.numbers);
  const [symbols, setSymbols] = useState(initial.symbols);
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(initial.excludeAmbiguous);

  const [wordCount, setWordCount] = useState(initial.wordCount);
  const [separator, setSeparator] = useState(initial.separator);
  const [capitalize, setCapitalize] = useState(initial.capitalize);
  const [includeNumber, setIncludeNumber] = useState(initial.includeNumber);

  const [generated, setGenerated] = useState('');

  const regenerate = useCallback(() => {
    if (mode === 'random') {
      if (!uppercase && !lowercase && !numbers && !symbols) {
        setLowercase(true);
        setGenerated(
          generateRandomPassword({
            length,
            uppercase: false,
            lowercase: true,
            numbers: false,
            symbols: false,
            excludeAmbiguous,
          })
        );
        return;
      }
      setGenerated(
        generateRandomPassword({
          length,
          uppercase,
          lowercase,
          numbers,
          symbols,
          excludeAmbiguous,
        })
      );
    } else {
      setGenerated(
        generatePassphrase({
          wordCount,
          separator,
          capitalize,
          includeNumber,
        })
      );
    }
  }, [
    capitalize,
    excludeAmbiguous,
    includeNumber,
    length,
    lowercase,
    mode,
    numbers,
    separator,
    symbols,
    uppercase,
    wordCount,
  ]);

  useEffect(() => {
    regenerate();
  }, [regenerate]);

  const entropyBits =
    mode === 'random'
      ? calculateRandomConfigEntropy({
          length,
          uppercase,
          lowercase,
          numbers,
          symbols,
          excludeAmbiguous,
        })
      : calculatePassphraseConfigEntropy({
          wordCount,
          separator,
          capitalize,
          includeNumber,
        });

  return (
    <div className={compact ? '' : 'detail-container'}>
      <section className="card" aria-labelledby={compact ? undefined : 'generator-page-title'}>
        {!compact && (
          <div>
            <h1 id="generator-page-title" className="detail-title">
              {t('generator.title')}
            </h1>
            <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: 13 }}>
              {t('generator.subtitle')}
            </p>
          </div>
        )}

        <div className="tab-strip" role="tablist" aria-label={t('generator.modeAria')}>
          <button
            type="button"
            role="tab"
            id={compact ? 'inline-gen-mode-random' : 'gen-mode-random'}
            aria-selected={mode === 'random'}
            className={`tab-btn ${mode === 'random' ? 'active' : ''}`}
            onClick={() => setMode('random')}
          >
            {t('generator.modeRandom')}
          </button>
          <button
            type="button"
            role="tab"
            id={compact ? 'inline-gen-mode-passphrase' : 'gen-mode-passphrase'}
            aria-selected={mode === 'passphrase'}
            className={`tab-btn ${mode === 'passphrase' ? 'active' : ''}`}
            onClick={() => setMode('passphrase')}
          >
            {t('generator.modePassphrase')}
          </button>
        </div>

        <div className="generator-preview mono" id={compact ? 'inline-gen-output' : 'gen-output'}>
          <span>{generated}</span>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="icon-btn"
              id={compact ? 'inline-gen-refresh-btn' : 'gen-refresh-btn'}
              title={t('generator.regenerateTitle')}
              aria-label={t('generator.regenerateAria')}
              onClick={regenerate}
            >
              <RefreshCw size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              id={compact ? 'inline-gen-copy-btn' : 'gen-copy-btn'}
              title={t('generator.copyTitle')}
              aria-label={t('generator.copyAria')}
              onClick={() => void copySecret(generated, t('generator.copyLabel'), true)}
            >
              <Copy size={16} />
            </button>
          </div>
        </div>

        <StrengthMeter password={generated} entropyOverride={entropyBits} />

        {mode === 'random' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="field-group">
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <label className="field-label" htmlFor={compact ? 'inline-gen-length' : 'gen-length'}>
                  {t('generator.lengthLabel')}
                </label>
                <span className="mono" style={{ fontWeight: 700, fontSize: 13 }}>
                  {t('generator.lengthValue', { count: length })}
                </span>
              </div>
              <div className="range-row">
                <input
                  id={compact ? 'inline-gen-length' : 'gen-length'}
                  type="range"
                  min={8}
                  max={64}
                  value={length}
                  onChange={(e) => setLength(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="checkbox-grid">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={uppercase}
                  onChange={(e) => setUppercase(e.target.checked)}
                />
                <span>{t('generator.uppercase')}</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={lowercase}
                  onChange={(e) => setLowercase(e.target.checked)}
                />
                <span>{t('generator.lowercase')}</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={numbers}
                  onChange={(e) => setNumbers(e.target.checked)}
                />
                <span>{t('generator.numbers')}</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={symbols}
                  onChange={(e) => setSymbols(e.target.checked)}
                />
                <span>{t('generator.symbols')}</span>
              </label>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={excludeAmbiguous}
                onChange={(e) => setExcludeAmbiguous(e.target.checked)}
              />
              <span>{t('generator.excludeAmbiguous')}</span>
            </label>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="field-group">
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <label className="field-label" htmlFor={compact ? 'inline-gen-words' : 'gen-words'}>
                  {t('generator.wordCountLabel')}
                </label>
                <span className="mono" style={{ fontWeight: 700, fontSize: 13 }}>
                  {t('generator.wordCountValue', { count: wordCount })}
                </span>
              </div>
              <div className="range-row">
                <input
                  id={compact ? 'inline-gen-words' : 'gen-words'}
                  type="range"
                  min={4}
                  max={10}
                  value={wordCount}
                  onChange={(e) => setWordCount(Number(e.target.value))}
                />
              </div>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor={compact ? 'inline-gen-sep' : 'gen-sep'}>
                {t('generator.separatorLabel')}
              </label>
              <select
                id={compact ? 'inline-gen-sep' : 'gen-sep'}
                className="select"
                value={separator}
                onChange={(e) => setSeparator(e.target.value)}
              >
                <option value="-">{t('generator.sepHyphen')}</option>
                <option value=".">{t('generator.sepPeriod')}</option>
                <option value="_">{t('generator.sepUnderscore')}</option>
                <option value=" ">{t('generator.sepSpace')}</option>
              </select>
            </div>

            <div className="checkbox-grid">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={capitalize}
                  onChange={(e) => setCapitalize(e.target.checked)}
                />
                <span>{t('generator.capitalize')}</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={includeNumber}
                  onChange={(e) => setIncludeNumber(e.target.checked)}
                />
                <span>{t('generator.includeNumber')}</span>
              </label>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn" onClick={regenerate}>
            <RefreshCw size={15} />
            {t('generator.regenerateBtn')}
          </button>
          {onUsePassword ? (
            <button
              type="button"
              id="inline-gen-use-btn"
              className="btn btn-primary"
              onClick={() => onUsePassword(generated)}
            >
              <Check size={15} />
              {t('generator.usePassword')}
            </button>
          ) : (
            <button
              type="button"
              id="gen-copy-primary-btn"
              className="btn btn-primary"
              onClick={() => void copySecret(generated, t('generator.copyLabel'), true)}
            >
              <Copy size={15} />
              {t('generator.copyPassword')}
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
