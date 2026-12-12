import React, { useRef, useState } from 'react';
import { AlertTriangle, BookOpen, Cloud, Eye, EyeOff, FileUp, Shield, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { useVault } from '../state/VaultContext';
import { GoogleDriveTutorial } from './GoogleDriveTutorial';
import { LanguageSelector } from './LanguageSelector';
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
  const { t, translateError } = useI18n();

  const [mode, setMode] = useState<OnboardingMode>('create');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [clientId, setClientId] = useState(effectiveClientId);
  const [showDriveTutorial, setShowDriveTutorial] = useState(false);
  const driveClientIdInputRef = useRef<HTMLInputElement>(null);
  const [importJson, setImportJson] = useState('');
  const [importFileName, setImportFileName] = useState('');

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 10) {
      setError(t('onboarding.errorMinLength'));
      return;
    }
    if (password !== confirmPassword) {
      setError(t('onboarding.errorMismatch'));
      return;
    }

    setBusy(true);
    try {
      await createNewVault(password);
    } catch (err) {
      setError(translateError(err, 'onboarding.errorCreateFailed'));
    } finally {
      setBusy(false);
    }
  };

  const handleDriveRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!clientId.trim()) {
      setError(t('onboarding.errorMissingClientId'));
      return;
    }
    if (!password) {
      setError(t('onboarding.errorMissingDrivePassword'));
      return;
    }

    setBusy(true);
    try {
      await restoreFromDriveOnOnboarding(clientId.trim(), password);
    } catch (err) {
      setError(translateError(err, 'onboarding.errorDriveRestoreFailed'));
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
      setError(t('onboarding.errorMissingBackupFile'));
      return;
    }
    if (!password) {
      setError(t('onboarding.errorMissingBackupPassword'));
      return;
    }

    setBusy(true);
    try {
      await restoreFromEncryptedBackup(importJson, password);
    } catch (err) {
      setError(translateError(err, 'onboarding.errorBackupRestoreFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-screen">
      <section className="auth-card" aria-labelledby="onboarding-heading">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div className="brand-header" style={{ justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="brand-mark" aria-hidden="true">
                <Shield size={22} />
              </div>
              <h1 id="onboarding-heading" className="brand-title">
                {t('app.name')}
              </h1>
            </div>
            <LanguageSelector compact id="onboarding-language-select" />
          </div>
          <p className="brand-subtitle">{t('onboarding.subtitle')}</p>
        </div>

        <div className="tab-strip" role="tablist" aria-label={t('onboarding.tabsAriaLabel')}>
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
            {t('onboarding.tabCreate')}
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
            {t('onboarding.tabDrive')}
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
            {t('onboarding.tabImport')}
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
              <span>{t('onboarding.zeroKnowledgeWarning')}</span>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="onboarding-master-password">
                {t('onboarding.masterPassword')}
              </label>
              <div className="input-with-action">
                <input
                  id="onboarding-master-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input mono"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('onboarding.masterPasswordPlaceholder')}
                  autoComplete="new-password"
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
              <StrengthMeter password={password} />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="onboarding-confirm-password">
                {t('onboarding.confirmMasterPassword')}
              </label>
              <input
                id="onboarding-confirm-password"
                type={showPassword ? 'text' : 'password'}
                className="input mono"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t('onboarding.confirmMasterPasswordPlaceholder')}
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
              {busy ? t('onboarding.createBusy') : t('onboarding.createSubmit')}
            </button>
          </form>
        )}

        {mode === 'drive' && (
          <form onSubmit={handleDriveRestore} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="callout">
              <Cloud size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                {t('onboarding.driveDescription', {
                  file: 'vault.enc.json',
                  folder: 'appDataFolder',
                })}
              </span>
            </div>

            <button
              type="button"
              id="onboarding-open-drive-tutorial-btn"
              className="btn btn-sm"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => setShowDriveTutorial(true)}
            >
              <BookOpen size={14} />
              {t('onboarding.driveTutorialBtn')}
            </button>

            {!isOnline && (
              <div className="callout callout-warning">
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{t('onboarding.driveOfflineWarning')}</span>
              </div>
            )}

            <div className="field-group">
              <label className="field-label" htmlFor="onboarding-drive-client-id">
                {t('onboarding.driveClientIdLabel')}
              </label>
              <input
                ref={driveClientIdInputRef}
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
                {t('onboarding.driveVaultPasswordLabel')}
              </label>
              <div className="input-with-action">
                <input
                  id="onboarding-drive-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input mono"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('onboarding.driveVaultPasswordPlaceholder')}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="input-trailing-btn"
                  aria-label={showPassword ? t('common.hidePassword') : t('common.showPassword')}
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
              {busy ? t('onboarding.driveBusy') : t('onboarding.driveSubmit')}
            </button>
          </form>
        )}

        {mode === 'import' && (
          <form onSubmit={handleBackupRestore} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="callout">
              <FileUp size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>{t('onboarding.importDescription', { ext: '.vault.json' })}</span>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="onboarding-backup-file">
                {t('onboarding.importFileLabel')}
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
                  {t('onboarding.importSelectedFile', { name: importFileName })}
                </span>
              )}
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="onboarding-backup-password">
                {t('onboarding.importPasswordLabel')}
              </label>
              <div className="input-with-action">
                <input
                  id="onboarding-backup-password"
                  type={showPassword ? 'text' : 'password'}
                  className="input mono"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t('onboarding.importPasswordPlaceholder')}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="input-trailing-btn"
                  aria-label={showPassword ? t('common.hidePassword') : t('common.showPassword')}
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
              {busy ? t('onboarding.importBusy') : t('onboarding.importSubmit')}
            </button>
          </form>
        )}
      </section>

      {showDriveTutorial && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="onboarding-drive-tutorial-title"
        >
          <div className="modal-card modal-wide">
            <div className="modal-header">
              <h2 id="onboarding-drive-tutorial-title" className="modal-title">
                {t('onboarding.driveTutorialModalTitle')}
              </h2>
              <button
                type="button"
                id="close-onboarding-drive-tutorial-btn"
                className="icon-btn"
                aria-label={t('common.close')}
                onClick={() => setShowDriveTutorial(false)}
              >
                <X size={18} />
              </button>
            </div>
            <GoogleDriveTutorial
              connectButtonLabel={t('onboarding.driveSubmit')}
              onGoToInput={() => {
                setShowDriveTutorial(false);
                window.setTimeout(() => {
                  driveClientIdInputRef.current?.focus();
                }, 0);
              }}
            />
          </div>
        </div>
      )}
    </main>
  );
};
