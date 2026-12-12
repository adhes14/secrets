import React, { useState } from 'react';
import { AlertTriangle, Eye, EyeOff, KeyRound, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { useVault } from '../state/VaultContext';

export const RemoteKeyChangeModal: React.FC = () => {
  const {
    remoteKeyChange,
    syncMeta,
    resolveRemoteKeyChangeMerge,
    resolveRemoteKeyChangeAdopt,
    dismissRemoteKeyChange,
  } = useVault();
  const { t, translateError } = useI18n();

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!remoteKeyChange) return null;

  const runAction = async (action: 'merge' | 'adopt') => {
    setError(null);
    if (!password) {
      setError(t('sync.remoteKeyMissingPassword'));
      return;
    }

    setBusy(true);
    try {
      if (action === 'merge') {
        await resolveRemoteKeyChangeMerge(password);
      } else {
        await resolveRemoteKeyChangeAdopt(password);
      }
      setPassword('');
      setShowPassword(false);
    } catch (err) {
      setError(translateError(err, 'sync.remoteKeyError'));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runAction('merge');
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="remote-key-change-title"
    >
      <form className="modal-card" onSubmit={handleSubmit}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <KeyRound size={20} style={{ color: 'var(--warning)' }} />
            <h2 id="remote-key-change-title" className="modal-title">
              {t('sync.remoteKeyTitle')}
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label={t('common.close')}
            disabled={busy}
            onClick={dismissRemoteKeyChange}
          >
            <X size={18} />
          </button>
        </div>

        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
          {t('sync.remoteKeyBody')}
        </p>
        <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-muted)' }}>
          {t('sync.remoteKeyMergeNote')}
        </p>

        {error && (
          <div className="callout callout-danger" role="alert">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        <div className="field-group">
          <label className="field-label" htmlFor="remote-key-change-password">
            {t('sync.remoteKeyPasswordLabel')}
          </label>
          <div className="input-with-action">
            <input
              id="remote-key-change-password"
              type={showPassword ? 'text' : 'password'}
              className="input mono"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t('sync.remoteKeyPasswordPlaceholder')}
              autoComplete="current-password"
              autoFocus
              disabled={busy}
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

        <div className="modal-footer" style={{ flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy}
            onClick={dismissRemoteKeyChange}
          >
            {t('common.cancel')}
          </button>
          {syncMeta.pendingChanges && (
            <button
              type="button"
              id="remote-key-adopt-btn"
              className="btn"
              disabled={busy}
              onClick={() => void runAction('adopt')}
            >
              {t('sync.remoteKeyAdoptBtn')}
            </button>
          )}
          <button
            type="submit"
            id="remote-key-sync-btn"
            className="btn btn-primary"
            disabled={busy}
          >
            {busy ? t('sync.remoteKeyBusy') : t('sync.remoteKeySyncBtn')}
          </button>
        </div>
      </form>
    </div>
  );
};
