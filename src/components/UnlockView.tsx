import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { useVault } from '../state/VaultContext';
import { LanguageSelector } from './LanguageSelector';

function getBackoffSeconds(failedAttempts: number): number {
  if (failedAttempts < 3) return 0;
  if (failedAttempts === 3) return 5;
  if (failedAttempts === 4) return 15;
  if (failedAttempts === 5) return 30;
  return 60;
}

export const UnlockView: React.FC = () => {
  const { unlockVault, resetLocalVault, syncMeta, isOnline } = useVault();
  const { t, translateError } = useI18n();

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const [showResetModal, setShowResetModal] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');

  const confirmWord = t('unlock.resetConfirmWord');

  useEffect(() => {
    if (cooldownSeconds <= 0) return undefined;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldownSeconds > 0 || busy) return;
    setError(null);
    if (!password) {
      setError(t('unlock.errorEmptyPassword'));
      return;
    }

    setBusy(true);
    try {
      await unlockVault(password);
      setPassword('');
      setFailedAttempts(0);
      setCooldownSeconds(0);
    } catch (err) {
      const nextFailures = failedAttempts + 1;
      setFailedAttempts(nextFailures);
      const waitSeconds = getBackoffSeconds(nextFailures);
      if (waitSeconds > 0) {
        setCooldownSeconds(waitSeconds);
      }
      setError(translateError(err, 'unlock.errorUnlockFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (resetConfirmText.trim().toUpperCase() !== confirmWord) return;
    await resetLocalVault();
    setShowResetModal(false);
  };

  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="unlock-heading">
        <div className="brand-header" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="brand-mark" aria-hidden="true">
              <Lock size={20} />
            </div>
            <div>
              <h1 id="unlock-heading" className="brand-title">
                {t('app.name')}
              </h1>
              <p className="brand-subtitle">{t('unlock.subtitle')}</p>
            </div>
          </div>

          <span className={`badge ${isOnline ? 'badge-neutral' : 'badge-warning'}`}>
            {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
            {isOnline ? t('common.online') : t('common.offline')}
          </span>
        </div>

        {syncMeta.pendingChanges && (
          <div className="callout callout-warning">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{t('unlock.pendingChangesNotice')}</span>
          </div>
        )}

        {error && (
          <div className="callout callout-danger" role="alert">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        {cooldownSeconds > 0 && (
          <div className="callout callout-warning" role="status" aria-live="polite">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{t('unlock.cooldownNotice', { seconds: cooldownSeconds })}</span>
          </div>
        )}

        <form onSubmit={handleUnlock} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="unlock-master-password">
              {t('unlock.masterPasswordLabel')}
            </label>
            <div className="input-with-action">
              <input
                id="unlock-master-password"
                type={showPassword ? 'text' : 'password'}
                className="input mono"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('unlock.masterPasswordPlaceholder')}
                autoComplete="current-password"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="none"
                autoFocus
                required
              />
              <button
                type="button"
                className="input-trailing-btn"
                aria-label={
                  showPassword
                    ? t('onboarding.hideMasterPassword')
                    : t('onboarding.showMasterPassword')
                }
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            id="unlock-vault-btn"
            className="btn btn-primary"
            disabled={busy || cooldownSeconds > 0}
          >
            {busy
              ? t('unlock.busy')
              : cooldownSeconds > 0
                ? t('unlock.cooldownButton', { seconds: cooldownSeconds })
                : t('unlock.submit')}
          </button>
        </form>

        <div className="unlock-how-it-works">
          <button
            type="button"
            id="unlock-how-it-works-btn"
            className="btn btn-ghost btn-sm"
            aria-expanded={showHowItWorks}
            onClick={() => setShowHowItWorks((v) => !v)}
          >
            <ShieldCheck size={14} />
            <span>{t('unlock.howItWorksBtn')}</span>
            {showHowItWorks ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {showHowItWorks && (
            <div className="callout callout-accent" style={{ marginTop: 8 }}>
              <span>{t('unlock.howItWorksSummary')}</span>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {t('unlock.cryptoFooter')}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0, maxWidth: '100%' }}>
            <LanguageSelector compact id="unlock-language-select" />
            <button
              type="button"
              id="open-reset-vault-btn"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowResetModal(true)}
            >
              {t('unlock.resetButton')}
            </button>
          </div>
        </div>
      </section>

      {showResetModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="reset-dialog-title">
          <div className="modal-card">
            <div className="modal-header">
              <h2 id="reset-dialog-title" className="modal-title">
                {t('unlock.resetModalTitle')}
              </h2>
            </div>
            <div className="callout callout-danger">
              <Trash2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{t('unlock.resetModalWarning', { ext: '.vault.json' })}</span>
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="confirm-reset-input">
                {t('unlock.resetConfirmLabel', { word: confirmWord })}
              </label>
              <input
                id="confirm-reset-input"
                type="text"
                className="input mono"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder={confirmWord}
              />
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setShowResetModal(false);
                  setResetConfirmText('');
                }}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                id="confirm-reset-vault-btn"
                className="btn btn-danger"
                disabled={resetConfirmText.trim().toUpperCase() !== confirmWord}
                onClick={() => void handleReset()}
              >
                {t('unlock.resetConfirmAction')}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
