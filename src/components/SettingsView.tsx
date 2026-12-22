import React, { useState } from 'react';
import { Download, KeyRound, ShieldAlert, ShieldCheck, Trash2, Upload } from 'lucide-react';
import type { VaultImportPreview } from '../backup/vaultExportImport';
import { detectKdfProfile, type KdfSecurityProfile } from '../crypto/kdf';
import { validateMasterPassword } from '../generator/passwordGenerator';
import { useI18n } from '../i18n/I18nContext';
import { useVault } from '../state/VaultContext';
import type { ThemePreference } from '../types/vault';
import { LanguageSelector } from './LanguageSelector';
import { StrengthMeter } from './StrengthMeter';

export const SettingsView: React.FC = () => {
  const {
    appPrefs,
    vaultData,
    currentKdf,
    updatePreferences,
    changePassword,
    exportVault,
    previewImport,
    commitImport,
    emptyTrash,
    resetLocalVault,
    notify,
  } = useVault();
  const { t, translateError } = useI18n();

  const detectedProfile = currentKdf ? detectKdfProfile(currentKdf) : 'standard';

  // Change master password modal state
  const [showChangePw, setShowChangePw] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [selectedKdfProfile, setSelectedKdfProfile] = useState<KdfSecurityProfile>(
    detectedProfile === 'custom' ? 'standard' : detectedProfile
  );
  const [rotateDek, setRotateDek] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  // Export modal state
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportPw, setExportPw] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // Import modal state
  const [showImportModal, setShowImportModal] = useState(false);
  const [importJson, setImportJson] = useState('');
  const [importFileName, setImportFileName] = useState('');
  const [importPw, setImportPw] = useState('');
  const [importPreview, setImportPreview] = useState<VaultImportPreview | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  // Reset modal state
  const [showResetModal, setShowResetModal] = useState(false);
  const [resetText, setResetText] = useState('');

  const trashedCount = vaultData?.entries.filter((e) => Boolean(e.deletedAt)).length ?? 0;
  const confirmWord = t('unlock.resetConfirmWord');
  const newPwValidation = newPw ? validateMasterPassword(newPw) : null;

  const openChangePasswordModal = () => {
    setPwError(null);
    setCurrentPw('');
    setNewPw('');
    setConfirmPw('');
    setRotateDek(false);
    setSelectedKdfProfile(detectedProfile === 'custom' ? 'standard' : detectedProfile);
    setShowChangePw(true);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    const validation = validateMasterPassword(newPw);
    if (!validation.valid) {
      if (validation.error === 'TOO_SHORT') {
        setPwError(t('settings.errorPwMinLength'));
      } else if (validation.error === 'TRIVIAL_PATTERN') {
        setPwError(t('onboarding.errorTrivialPattern'));
      } else {
        setPwError(t('onboarding.errorTooWeak'));
      }
      return;
    }
    if (newPw !== confirmPw) {
      setPwError(t('settings.errorPwMismatch'));
      return;
    }
    setPwBusy(true);
    try {
      await changePassword(currentPw, newPw, {
        kdfProfile: selectedKdfProfile,
        rotateDek,
      });
      setShowChangePw(false);
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      setRotateDek(false);
    } catch (err) {
      setPwError(translateError(err, 'settings.errorPwFailed'));
    } finally {
      setPwBusy(false);
    }
  };

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setExportError(null);
    setExportBusy(true);
    try {
      const { json, filename } = await exportVault(exportPw);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setShowExportModal(false);
      setExportPw('');
      notify(t('settings.exportedToast', { filename }), 'success');
    } catch (err) {
      setExportError(translateError(err, 'settings.errorExportFailed'));
    } finally {
      setExportBusy(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportFileName(file.name);
    setImportJson(await file.text());
    setImportPreview(null);
    setImportError(null);
  };

  const handlePreviewImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    if (!importJson) {
      setImportError(t('settings.errorImportSelectFile'));
      return;
    }
    setImportBusy(true);
    try {
      const preview = await previewImport(importJson, importPw);
      setImportPreview(preview);
    } catch (err) {
      setImportError(translateError(err, 'settings.errorImportDecrypt'));
    } finally {
      setImportBusy(false);
    }
  };

  const handleCommitImport = async () => {
    if (!importPreview) return;
    setImportBusy(true);
    try {
      await commitImport(importPreview.data, importMode);
      setShowImportModal(false);
      setImportJson('');
      setImportFileName('');
      setImportPw('');
      setImportPreview(null);
    } catch (err) {
      setImportError(translateError(err, 'settings.errorImportApply'));
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <div className="detail-container">
      <section className="card" aria-labelledby="settings-page-title">
        <h1 id="settings-page-title" className="detail-title">
          {t('settings.title')}
        </h1>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="theme-select">
              {t('settings.themeLabel')}
            </label>
            <select
              id="theme-select"
              className="select"
              value={appPrefs.theme}
              onChange={(e) => void updatePreferences({ theme: e.target.value as ThemePreference })}
            >
              <option value="system">{t('settings.themeSystem')}</option>
              <option value="light">{t('settings.themeLight')}</option>
              <option value="dark">{t('settings.themeDark')}</option>
            </select>
          </div>

          <LanguageSelector id="settings-language-select" />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="autolock-select">
              {t('settings.autoLockLabel')}
            </label>
            <select
              id="autolock-select"
              className="select"
              value={appPrefs.autoLockMinutes}
              onChange={(e) => void updatePreferences({ autoLockMinutes: Number(e.target.value) })}
            >
              <option value={1}>{t('settings.minuteSingular')}</option>
              <option value={5}>{t('settings.minutes', { count: 5 })}</option>
              <option value={15}>{t('settings.minutes', { count: 15 })}</option>
              <option value={30}>{t('settings.minutes', { count: 30 })}</option>
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="clipboard-clear-select">
              {t('settings.clipboardClearLabel')}
            </label>
            <select
              id="clipboard-clear-select"
              className="select"
              value={appPrefs.clipboardClearSeconds}
              onChange={(e) =>
                void updatePreferences({ clipboardClearSeconds: Number(e.target.value) })
              }
            >
              <option value={15}>{t('settings.seconds', { count: 15 })}</option>
              <option value={30}>{t('settings.seconds', { count: 30 })}</option>
              <option value={60}>{t('settings.seconds', { count: 60 })}</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="background-lock-select">
              {t('settings.backgroundLockLabel')}
            </label>
            <select
              id="background-lock-select"
              className="select"
              value={appPrefs.lockOnBackgroundSeconds}
              onChange={(e) =>
                void updatePreferences({ lockOnBackgroundSeconds: Number(e.target.value) })
              }
            >
              <option value={0}>{t('settings.backgroundLockImmediate')}</option>
              <option value={15}>{t('settings.seconds', { count: 15 })}</option>
              <option value={60}>{t('settings.minuteSingular')}</option>
              <option value={-1}>{t('settings.backgroundLockDisabled')}</option>
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="autohide-secrets-select">
              {t('settings.autoHideSecretsLabel')}
            </label>
            <select
              id="autohide-secrets-select"
              className="select"
              value={appPrefs.autoHideSecretsSeconds}
              onChange={(e) =>
                void updatePreferences({ autoHideSecretsSeconds: Number(e.target.value) })
              }
            >
              <option value={15}>{t('settings.seconds', { count: 15 })}</option>
              <option value={30}>{t('settings.seconds', { count: 30 })}</option>
              <option value={60}>{t('settings.seconds', { count: 60 })}</option>
              <option value={0}>{t('settings.autoHideManual')}</option>
            </select>
          </div>
        </div>

        <label className="checkbox-row" htmlFor="privacy-screen-toggle">
          <input
            id="privacy-screen-toggle"
            type="checkbox"
            checked={appPrefs.privacyScreenOnBlur}
            onChange={(e) =>
              void updatePreferences({ privacyScreenOnBlur: e.target.checked })
            }
          />
          <span>
            <strong style={{ display: 'block', fontWeight: 600 }}>
              {t('settings.privacyScreenLabel')}
            </strong>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              {t('settings.privacyScreenHint')}
            </span>
          </span>
        </label>

        {currentKdf && (
          <div className="callout">
            <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2, color: 'var(--accent)' }} />
            <span>
              <strong>{t('settings.securityProfileLabel')}:</strong>{' '}
              {t('settings.securityProfileValue', {
                profile: t(`security.kdfProfile.${detectedProfile}` as const),
                memoryMiB: Math.round(currentKdf.memoryKiB / 1024),
                iterations: currentKdf.iterations,
              })}
            </span>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
          <button
            type="button"
            id="open-change-password-btn"
            className="btn"
            onClick={openChangePasswordModal}
          >
            <KeyRound size={15} />
            {t('settings.changePasswordBtn')}
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="migration-section-title">
        <div>
          <h2 id="migration-section-title" className="modal-title">
            {t('settings.migrationTitle')}
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
            {t('settings.migrationSubtitle')}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            id="open-export-modal-btn"
            className="btn btn-primary"
            onClick={() => {
              setExportError(null);
              setExportPw('');
              setShowExportModal(true);
            }}
          >
            <Download size={15} />
            {t('settings.exportBtn')}
          </button>
          <button
            type="button"
            id="open-import-modal-btn"
            className="btn"
            onClick={() => {
              setImportError(null);
              setImportPreview(null);
              setShowImportModal(true);
            }}
          >
            <Upload size={15} />
            {t('settings.importBtn')}
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="danger-zone-title">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldAlert size={18} style={{ color: 'var(--danger)' }} />
          <h2 id="danger-zone-title" className="modal-title">
            {t('settings.dangerZoneTitle')}
          </h2>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn"
            disabled={trashedCount === 0}
            onClick={() => void emptyTrash()}
          >
            <Trash2 size={15} />
            {t('settings.emptyTrashBtn', { count: trashedCount })}
          </button>
          <button
            type="button"
            id="settings-reset-vault-btn"
            className="btn btn-danger"
            onClick={() => {
              setResetText('');
              setShowResetModal(true);
            }}
          >
            <Trash2 size={15} />
            {t('settings.resetVaultBtn')}
          </button>
        </div>
      </section>

      {showChangePw && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="change-pw-title">
          <form className="modal-card" onSubmit={handleChangePassword}>
            <div className="modal-header">
              <h2 id="change-pw-title" className="modal-title">
                {t('settings.changePwTitle')}
              </h2>
            </div>
            {pwError && (
              <div className="callout callout-danger" role="alert">
                <span>{pwError}</span>
              </div>
            )}
            <div className="field-group">
              <label className="field-label" htmlFor="current-master-pw">
                {t('settings.currentPwLabel')}
              </label>
              <input
                id="current-master-pw"
                type="password"
                className="input mono"
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
                autoComplete="current-password"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="none"
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="new-master-pw">
                {t('settings.newPwLabel')}
              </label>
              <input
                id="new-master-pw"
                type="password"
                className="input mono"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                autoComplete="new-password"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="none"
                required
              />
              <StrengthMeter password={newPw} />
              {newPwValidation?.warning === 'BELOW_RECOMMENDED' && (
                <p className="field-hint-warning">{t('onboarding.weakRecommendedWarning')}</p>
              )}
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="confirm-new-master-pw">
                {t('settings.confirmNewPwLabel')}
              </label>
              <input
                id="confirm-new-master-pw"
                type="password"
                className="input mono"
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                autoComplete="new-password"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="none"
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="settings-kdf-profile">
                {t('settings.kdfProfileSelectLabel')}
              </label>
              <select
                id="settings-kdf-profile"
                className="select"
                value={selectedKdfProfile}
                onChange={(e) => setSelectedKdfProfile(e.target.value as KdfSecurityProfile)}
              >
                <option value="standard">{t('security.kdfProfile.standard')}</option>
                <option value="high">{t('security.kdfProfile.high')}</option>
                <option value="maximum">{t('security.kdfProfile.maximum')}</option>
              </select>
            </div>
            <div className="field-group">
              <label
                htmlFor="settings-rotate-dek-checkbox"
                style={{ display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', fontSize: 13 }}
              >
                <input
                  id="settings-rotate-dek-checkbox"
                  type="checkbox"
                  checked={rotateDek}
                  onChange={(e) => setRotateDek(e.target.checked)}
                  style={{ marginTop: 3 }}
                />
                <span>
                  <strong style={{ display: 'block', fontWeight: 600 }}>
                    {t('settings.rotateDekLabel')}
                  </strong>
                  <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {t('settings.rotateDekHint')}
                  </span>
                </span>
              </label>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setShowChangePw(false)}>
                {t('common.cancel')}
              </button>
              <button type="submit" id="confirm-change-pw-btn" className="btn btn-primary" disabled={pwBusy}>
                {pwBusy ? t('settings.changePwBusy') : t('settings.changePwSubmit')}
              </button>
            </div>
          </form>
        </div>
      )}

      {showExportModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="export-modal-title">
          <form className="modal-card" onSubmit={handleExport}>
            <div className="modal-header">
              <h2 id="export-modal-title" className="modal-title">
                {t('settings.exportModalTitle')}
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              {t('settings.exportModalDesc', { ext: '.vault.json' })}
            </p>
            {exportError && (
              <div className="callout callout-danger" role="alert">
                <span>{exportError}</span>
              </div>
            )}
            <div className="field-group">
              <label className="field-label" htmlFor="export-confirm-pw">
                {t('settings.exportPasswordLabel')}
              </label>
              <input
                id="export-confirm-pw"
                type="password"
                className="input mono"
                value={exportPw}
                onChange={(e) => setExportPw(e.target.value)}
                autoComplete="current-password"
                spellCheck={false}
                autoCorrect="off"
                autoCapitalize="none"
                autoFocus
                required
              />
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setShowExportModal(false)}>
                {t('common.cancel')}
              </button>
              <button type="submit" id="confirm-export-btn" className="btn btn-primary" disabled={exportBusy}>
                {exportBusy ? t('settings.exportBusy') : t('settings.exportSubmit')}
              </button>
            </div>
          </form>
        </div>
      )}

      {showImportModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="import-modal-title">
          <div className="modal-card">
            <div className="modal-header">
              <h2 id="import-modal-title" className="modal-title">
                {t('settings.importModalTitle')}
              </h2>
            </div>
            {importError && (
              <div className="callout callout-danger" role="alert">
                <span>{importError}</span>
              </div>
            )}

            {!importPreview ? (
              <form onSubmit={handlePreviewImport} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="import-file-input">
                    {t('settings.importSelectFileLabel')}
                  </label>
                  <input
                    id="import-file-input"
                    type="file"
                    accept=".json,.vault.json,application/json"
                    className="input"
                    onChange={handleImportFile}
                  />
                  {importFileName && (
                    <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {t('settings.importFileName', { name: importFileName })}
                    </span>
                  )}
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="import-password-input">
                    {t('settings.importPasswordLabel')}
                  </label>
                  <input
                    id="import-password-input"
                    type="password"
                    className="input mono"
                    value={importPw}
                    onChange={(e) => setImportPw(e.target.value)}
                    placeholder={t('settings.importPasswordPlaceholder')}
                    autoComplete="off"
                    spellCheck={false}
                    autoCorrect="off"
                    autoCapitalize="none"
                    required
                  />
                </div>

                <div className="modal-footer">
                  <button type="button" className="btn" onClick={() => setShowImportModal(false)}>
                    {t('common.cancel')}
                  </button>
                  <button type="submit" id="preview-import-btn" className="btn btn-primary" disabled={importBusy}>
                    {importBusy ? t('settings.importPreviewBusy') : t('settings.importPreviewSubmit')}
                  </button>
                </div>
              </form>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="callout callout-accent">
                  <span>
                    {t('settings.importUnlockedSummary', {
                      logins: importPreview.loginCount,
                      notes: importPreview.noteCount,
                      folders: importPreview.folderCount,
                      trashed: importPreview.trashedCount,
                    })}
                  </span>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="import-mode-select">
                    {t('settings.importStrategyLabel')}
                  </label>
                  <select
                    id="import-mode-select"
                    className="select"
                    value={importMode}
                    onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}
                  >
                    <option value="merge">{t('settings.importStrategyMerge')}</option>
                    <option value="replace">{t('settings.importStrategyReplace')}</option>
                  </select>
                </div>

                <div className="modal-footer">
                  <button type="button" className="btn" onClick={() => setImportPreview(null)}>
                    {t('common.back')}
                  </button>
                  <button
                    type="button"
                    id="commit-import-btn"
                    className="btn btn-primary"
                    disabled={importBusy}
                    onClick={() => void handleCommitImport()}
                  >
                    {importBusy ? t('settings.importBusy') : t('settings.importApplyBtn')}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showResetModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="settings-reset-title">
          <div className="modal-card">
            <div className="modal-header">
              <h2 id="settings-reset-title" className="modal-title">
                {t('unlock.resetModalTitle')}
              </h2>
            </div>
            <div className="callout callout-danger">
              <span>{t('settings.resetModalWarning')}</span>
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="settings-reset-confirm">
                {t('unlock.resetConfirmLabel', { word: confirmWord })}
              </label>
              <input
                id="settings-reset-confirm"
                type="text"
                className="input mono"
                value={resetText}
                onChange={(e) => setResetText(e.target.value)}
                placeholder={confirmWord}
              />
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setShowResetModal(false)}>
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={resetText.trim().toUpperCase() !== confirmWord}
                onClick={() => void resetLocalVault()}
              >
                {t('unlock.resetConfirmAction')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
