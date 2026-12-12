import React, { useState } from 'react';
import { AlertTriangle, Eye, EyeOff, Lock, Trash2, Wifi, WifiOff } from 'lucide-react';
import { useVault } from '../state/VaultContext';

export const UnlockView: React.FC = () => {
  const { unlockVault, resetLocalVault, syncMeta, isOnline } = useVault();

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showResetModal, setShowResetModal] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!password) {
      setError('Enter your master password.');
      return;
    }

    setBusy(true);
    try {
      await unlockVault(password);
      setPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to unlock vault.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (resetConfirmText.trim().toUpperCase() !== 'RESET') return;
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
                Secrets
              </h1>
              <p className="brand-subtitle">Vault is locked</p>
            </div>
          </div>

          <span className={`badge ${isOnline ? 'badge-neutral' : 'badge-warning'}`}>
            {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
            {isOnline ? 'Online' : 'Offline'}
          </span>
        </div>

        {syncMeta.pendingChanges && (
          <div className="callout callout-warning">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              Local changes are queued for Google Drive sync. Unlock to inspect or synchronize when
              online.
            </span>
          </div>
        )}

        {error && (
          <div className="callout callout-danger" role="alert">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleUnlock} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="unlock-master-password">
              Master Password
            </label>
            <div className="input-with-action">
              <input
                id="unlock-master-password"
                type={showPassword ? 'text' : 'password'}
                className="input mono"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your master password"
                autoComplete="current-password"
                autoFocus
                required
              />
              <button
                type="button"
                className="input-trailing-btn"
                aria-label={showPassword ? 'Hide master password' : 'Show master password'}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button type="submit" id="unlock-vault-btn" className="btn btn-primary" disabled={busy}>
            {busy ? 'Unlocking vault...' : 'Unlock Vault'}
          </button>
        </form>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Encrypted locally with Argon2id + AES-256-GCM
          </span>
          <button
            type="button"
            id="open-reset-vault-btn"
            className="btn btn-ghost btn-sm"
            onClick={() => setShowResetModal(true)}
          >
            Reset vault
          </button>
        </div>
      </section>

      {showResetModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="reset-dialog-title">
          <div className="modal-card">
            <div className="modal-header">
              <h2 id="reset-dialog-title" className="modal-title">
                Reset Local Vault
              </h2>
            </div>
            <div className="callout callout-danger">
              <Trash2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                This permanently deletes the encrypted vault stored on this browser. Any unsynced
                local changes will be lost unless you have a Google Drive copy or{' '}
                <code>.vault.json</code> backup.
              </span>
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="confirm-reset-input">
                Type RESET to confirm
              </label>
              <input
                id="confirm-reset-input"
                type="text"
                className="input mono"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder="RESET"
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
                Cancel
              </button>
              <button
                type="button"
                id="confirm-reset-vault-btn"
                className="btn btn-danger"
                disabled={resetConfirmText.trim().toUpperCase() !== 'RESET'}
                onClick={() => void handleReset()}
              >
                Wipe Local Vault
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
