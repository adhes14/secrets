import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import {
  calculatePassphraseConfigEntropy,
  calculateRandomConfigEntropy,
  generatePassphrase,
  generateRandomPassword,
} from '../generator/passwordGenerator';
import { useVault } from '../state/VaultContext';
import { DEFAULT_GENERATOR_SETTINGS } from '../types/vault';
import { StrengthMeter } from './StrengthMeter';

interface GeneratorViewProps {
  compact?: boolean;
  onUsePassword?: (generated: string) => void;
}

export const GeneratorView: React.FC<GeneratorViewProps> = ({ compact = false, onUsePassword }) => {
  const { vaultData, copySecret } = useVault();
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
              Password Generator
            </h1>
            <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: 13 }}>
              Generated locally with Web Crypto CSPRNG and rejection sampling.
            </p>
          </div>
        )}

        <div className="tab-strip" role="tablist" aria-label="Generator mode">
          <button
            type="button"
            role="tab"
            id={compact ? 'inline-gen-mode-random' : 'gen-mode-random'}
            aria-selected={mode === 'random'}
            className={`tab-btn ${mode === 'random' ? 'active' : ''}`}
            onClick={() => setMode('random')}
          >
            Random Password
          </button>
          <button
            type="button"
            role="tab"
            id={compact ? 'inline-gen-mode-passphrase' : 'gen-mode-passphrase'}
            aria-selected={mode === 'passphrase'}
            className={`tab-btn ${mode === 'passphrase' ? 'active' : ''}`}
            onClick={() => setMode('passphrase')}
          >
            Passphrase
          </button>
        </div>

        <div className="generator-preview mono" id={compact ? 'inline-gen-output' : 'gen-output'}>
          <span>{generated}</span>
          <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="icon-btn"
              id={compact ? 'inline-gen-refresh-btn' : 'gen-refresh-btn'}
              title="Regenerate"
              aria-label="Regenerate password"
              onClick={regenerate}
            >
              <RefreshCw size={16} />
            </button>
            <button
              type="button"
              className="icon-btn"
              id={compact ? 'inline-gen-copy-btn' : 'gen-copy-btn'}
              title="Copy password"
              aria-label="Copy generated password"
              onClick={() => void copySecret(generated, 'Generated password', true)}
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
                  Length
                </label>
                <span className="mono" style={{ fontWeight: 700, fontSize: 13 }}>
                  {length} characters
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
                <span>Uppercase (A-Z)</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={lowercase}
                  onChange={(e) => setLowercase(e.target.checked)}
                />
                <span>Lowercase (a-z)</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={numbers}
                  onChange={(e) => setNumbers(e.target.checked)}
                />
                <span>Numbers (0-9)</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={symbols}
                  onChange={(e) => setSymbols(e.target.checked)}
                />
                <span>Symbols (!@#$)</span>
              </label>
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={excludeAmbiguous}
                onChange={(e) => setExcludeAmbiguous(e.target.checked)}
              />
              <span>Exclude ambiguous characters (0, O, 1, l, I, |)</span>
            </label>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="field-group">
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <label className="field-label" htmlFor={compact ? 'inline-gen-words' : 'gen-words'}>
                  Word Count
                </label>
                <span className="mono" style={{ fontWeight: 700, fontSize: 13 }}>
                  {wordCount} words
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
                Word Separator
              </label>
              <select
                id={compact ? 'inline-gen-sep' : 'gen-sep'}
                className="select"
                value={separator}
                onChange={(e) => setSeparator(e.target.value)}
              >
                <option value="-">Hyphen (-)</option>
                <option value=".">Period (.)</option>
                <option value="_">Underscore (_)</option>
                <option value=" ">Space</option>
              </select>
            </div>

            <div className="checkbox-grid">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={capitalize}
                  onChange={(e) => setCapitalize(e.target.checked)}
                />
                <span>Capitalize Words</span>
              </label>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={includeNumber}
                  onChange={(e) => setIncludeNumber(e.target.checked)}
                />
                <span>Include Number</span>
              </label>
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn" onClick={regenerate}>
            <RefreshCw size={15} />
            Regenerate
          </button>
          {onUsePassword ? (
            <button
              type="button"
              id="inline-gen-use-btn"
              className="btn btn-primary"
              onClick={() => onUsePassword(generated)}
            >
              <Check size={15} />
              Use This Password
            </button>
          ) : (
            <button
              type="button"
              id="gen-copy-primary-btn"
              className="btn btn-primary"
              onClick={() => void copySecret(generated, 'Generated password', true)}
            >
              <Copy size={15} />
              Copy Password
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
