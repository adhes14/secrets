import React, { useState } from 'react';
import { AlertTriangle, Cloud, Eye, EyeOff, FileUp, Shield } from 'lucide-react';
import { useVault } from '../state/VaultContext';
import { StrengthMeter } from './StrengthMeter';

type OnboardingMode = 'create' | 'drive' | 'import';

export const OnboardingView: React.FC = () => {
  const {
    createNewVault,
    restoreFromDriveOnOnboarding,
    restoreFromEncryptedBackup,
    effectiveClientId,
    isOnline,
  } = useVault();

  const [mode, setMode] = useState<OnboardingMode>('create');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [clientId, setClientId] = useState(effectiveClientId);
  const [importJson, setImportJson] = useState('');
  const [importFileName, setImportFileName] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 10) {
      setError('Use a master password of at least 10 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Master passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      await createNewVault(password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create vault.');
    } finally {
      setBusy(false);
    }
  };

  const handleDriveRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!clientId.trim()) {
      setError('Enter your Google OAuth Client ID.');
      return;
    }
    if (!password) {
      setError('Enter the master password for your Google Drive vault.');
      return;
    }

    setBusy(true);
    try {
      await restoreFromDriveOnOnboarding(clientId.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restore from Google Drive.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    setImportJson(await file.text());
    setError(null);
  };

  const handleBackupRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!importJson) {
      setError('Choose a .vault.json backup file first.');
      return;
    }
    if (!password) {
      setError('Enter the master password used to encrypt this backup.');
      return;
    }

    setBusy(true);
    try {
      await restoreFromEncryptedBackup(importJson, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not decrypt backup file.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="onboarding-heading">
        <div className="brand-header">
          <div className="brand-mark" aria-hidden="true">
            <Shield size={22} />
          </div>
          <div>
            <h1 id="onboarding-heading" className="brand-title">
              Secrets
            </h1>
            <p className="brand-subtitle">
              Zero-knowledge offline password vault with Google Drive sync
            </p>
          </div>
        </div>

        <div className="tab-strip" role="tablist" aria-label="Vault setup options">
          <button
            type="button"
            role="tab"
            id="onboarding-tab-create"
            aria-selected={mode === 'create'}
            className={`tab-btn ${mode === 'create' ? 'active' : ''}`}
            onClick={() => {
              setMode('create');
              setError(null);
            }}
          >
            Create Vault
          </button>
          <button
            type="button"
            role="tab"
            id="onboarding-tab-drive"
            aria-selected={mode === 'drive'}
            className={`tab-btn ${mode === 'drive' ? 'active' : ''}`}
            onClick={() => {
              setMode('drive');
              setError(null);
            }}
          >
            Google Drive
          </button>
          <button
            type="button"
            role="tab"
            id="onboarding-tab-import"
            aria-selected={mode === 'import'}
            className={`tab-btn ${mode === 'import' ? 'active' : ''}`}
            onClick={() => {
              setMode('import');
              setError(null);
            }}
          >
            Import Backup
          </button>
        </div>

        {error && (
          <div className="callout callout-danger" role="alert">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        {mode === 'create' && (
          <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="callout callout-warning">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Your master password is never stored or transmitted. If you lose it, your encrypted
                vault cannot be recovered.
              </span>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="onboarding-master-password">
                Master Password
              </label>
              <div className="input-with-action">
                <input
                  id="onboarding-master-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input mono"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 10 characters"
                  autoComplete="new-password"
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
              <StrengthMeter password={password} />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="onboarding-confirm-password">
                Confirm Master Password
              </label>
              <input
                id="onboarding-confirm-password"
                type={showPassword ? 'text' : 'password'}
                className="input mono"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter master password"
                autoComplete="new-password"
                required
              />
            </div>

            <button
              type="submit"
              id="create-vault-submit-btn"
              className="btn btn-primary"
              disabled={busy}
            >
              {busy ? 'Deriving Argon2id keys...' : 'Create Encrypted Vault'}
            </button>
          </form>
        )}

        {mode === 'drive' && (
          <form onSubmit={handleDriveRestore} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="callout">
              <Cloud size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Connect to Google Drive to download and decrypt your existing{' '}
                <code>vault.enc.json</code> from your hidden <code>appDataFolder</code>.
              </span>
            </div>

            {!isOnline && (
              <div className="callout callout-warning">
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>You are currently offline. Connect to the internet to restore from Drive.</span>
              </div>
            )}

            <div className="field-group">
              <label className="field-label" htmlFor="onboarding-drive-client-id">
                Google OAuth Client ID
              </label>
              <input
                id="onboarding-drive-client-id"
                type="text"
                className="input mono"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="1234567890-abc.apps.googleusercontent.com"
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="onboarding-drive-password">
                Vault Master Password
              </label>
              <div className="input-with-action">
                <input
                  id="onboarding-drive-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input mono"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your existing master password"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="input-trailing-btn"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              id="restore-drive-submit-btn"
              className="btn btn-primary"
              disabled={busy || !isOnline}
            >
              {busy ? 'Connecting & decrypting...' : 'Connect Drive & Restore'}
            </button>
          </form>
        )}

        {mode === 'import' && (
          <form onSubmit={handleBackupRestore} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="callout">
              <FileUp size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                Restore your vault locally from an encrypted <code>.vault.json</code> backup file.
                Works 100% offline.
              </span>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="onboarding-backup-file">
                Encrypted Backup File (.vault.json)
              </label>
              <input
                id="onboarding-backup-file"
                type="file"
                accept=".json,.vault.json,application/json"
                className="input"
                onChange={handleFileChange}
              />
              {importFileName && (
                <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Selected: {importFileName}
                </span>
              )}
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="onboarding-backup-password">
                Backup Master Password
              </label>
              <div className="input-with-action">
                <input
                  id="onboarding-backup-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input mono"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password used to encrypt backup"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="input-trailing-btn"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              id="restore-backup-submit-btn"
              className="btn btn-primary"
              disabled={busy}
            >
              {busy ? 'Decrypting backup...' : 'Restore Encrypted Vault'}
            </button>
          </form>
        )}
      </section>
    </main>
  );
};
