import React, { useState } from 'react';
import { Download, KeyRound, ShieldAlert, Trash2, Upload } from 'lucide-react';
import type { VaultImportPreview } from '../backup/vaultExportImport';
import { useVault } from '../state/VaultContext';
import type { ThemePreference } from '../types/vault';
import { StrengthMeter } from './StrengthMeter';

export const SettingsView: React.FC = () => {
  const {
    appPrefs,
    vaultData,
    updatePreferences,
    changePassword,
    exportVault,
    previewImport,
    commitImport,
    emptyTrash,
    resetLocalVault,
    notify,
  } = useVault();

  // Change master password modal state
  const [showChangePw, setShowChangePw] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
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

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (newPw.length < 10) {
      setPwError('New master password must be at least 10 characters.');
      return;
    }
    if (newPw !== confirmPw) {
      setPwError('New master passwords do not match.');
      return;
    }
    setPwBusy(true);
    try {
      await changePassword(currentPw, newPw);
      setShowChangePw(false);
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Failed to change master password.');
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
      notify(`Exported ${filename}`, 'success');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed.');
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
      setImportError('Select a .vault.json backup file first.');
      return;
    }
    setImportBusy(true);
    try {
      const preview = await previewImport(importJson, importPw);
      setImportPreview(preview);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Could not decrypt backup file.');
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
      setImportError(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <div className="detail-container">
      <section className="card" aria-labelledby="settings-page-title">
        <h1 id="settings-page-title" className="detail-title">
          Settings &amp; Backups
        </h1>

        <div className="field-group">
          <label className="field-label" htmlFor="theme-select">
            Appearance Theme
          </label>
          <select
            id="theme-select"
            className="select"
            value={appPrefs.theme}
            onChange={(e) => void updatePreferences({ theme: e.target.value as ThemePreference })}
          >
            <option value="system">System Default</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="autolock-select">
              Auto-Lock Timeout
            </label>
            <select
              id="autolock-select"
              className="select"
              value={appPrefs.autoLockMinutes}
              onChange={(e) => void updatePreferences({ autoLockMinutes: Number(e.target.value) })}
            >
              <option value={1}>1 minute</option>
              <option value={5}>5 minutes</option>
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="clipboard-clear-select">
              Clipboard Auto-Clear
            </label>
            <select
              id="clipboard-clear-select"
              className="select"
              value={appPrefs.clipboardClearSeconds}
              onChange={(e) =>
                void updatePreferences({ clipboardClearSeconds: Number(e.target.value) })
              }
            >
              <option value={15}>15 seconds</option>
              <option value={30}>30 seconds</option>
              <option value={60}>60 seconds</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
          <button
            type="button"
            id="open-change-password-btn"
            className="btn"
            onClick={() => setShowChangePw(true)}
          >
            <KeyRound size={15} />
            Change Master Password
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="migration-section-title">
        <div>
          <h2 id="migration-section-title" className="modal-title">
            Export &amp; Import (.vault.json)
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
            Create portable AES-256-GCM encrypted backups or migrate from another device offline.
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
            Export Encrypted Vault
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
            Import Encrypted Backup
          </button>
        </div>
      </section>

      <section className="card" aria-labelledby="danger-zone-title">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <ShieldAlert size={18} style={{ color: 'var(--danger)' }} />
          <h2 id="danger-zone-title" className="modal-title">
            Storage &amp; Danger Zone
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
            Empty Trash ({trashedCount})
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
            Reset Local Vault
          </button>
        </div>
      </section>

      {showChangePw && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="change-pw-title">
          <form className="modal-card" onSubmit={handleChangePassword}>
            <div className="modal-header">
              <h2 id="change-pw-title" className="modal-title">
                Change Master Password
              </h2>
            </div>
            {pwError && (
              <div className="callout callout-danger" role="alert">
                <span>{pwError}</span>
              </div>
            )}
            <div className="field-group">
              <label className="field-label" htmlFor="current-master-pw">
                Current Master Password
              </label>
              <input
                id="current-master-pw"
                type="password"
                className="input mono"
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="new-master-pw">
                New Master Password
              </label>
              <input
                id="new-master-pw"
                type="password"
                className="input mono"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                required
              />
              <StrengthMeter password={newPw} />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="confirm-new-master-pw">
                Confirm New Master Password
              </label>
              <input
                id="confirm-new-master-pw"
                type="password"
                className="input mono"
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                required
              />
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setShowChangePw(false)}>
                Cancel
              </button>
              <button type="submit" id="confirm-change-pw-btn" className="btn btn-primary" disabled={pwBusy}>
                {pwBusy ? 'Re-wrapping vault key...' : 'Update Master Password'}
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
                Export Encrypted Vault
              </h2>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
              Confirm your master password to export your vault as an encrypted{' '}
              <code>.vault.json</code> file.
            </p>
            {exportError && (
              <div className="callout callout-danger" role="alert">
                <span>{exportError}</span>
              </div>
            )}
            <div className="field-group">
              <label className="field-label" htmlFor="export-confirm-pw">
                Master Password
              </label>
              <input
                id="export-confirm-pw"
                type="password"
                className="input mono"
                value={exportPw}
                onChange={(e) => setExportPw(e.target.value)}
                autoFocus
                required
              />
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setShowExportModal(false)}>
                Cancel
              </button>
              <button type="submit" id="confirm-export-btn" className="btn btn-primary" disabled={exportBusy}>
                {exportBusy ? 'Verifying...' : 'Download .vault.json'}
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
                Import Encrypted Backup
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
                    Select .vault.json Backup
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
                      File: {importFileName}
                    </span>
                  )}
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="import-password-input">
                    Backup Master Password
                  </label>
                  <input
                    id="import-password-input"
                    type="password"
                    className="input mono"
                    value={importPw}
                    onChange={(e) => setImportPw(e.target.value)}
                    placeholder="Password used when backup was exported"
                    required
                  />
                </div>

                <div className="modal-footer">
                  <button type="button" className="btn" onClick={() => setShowImportModal(false)}>
                    Cancel
                  </button>
                  <button type="submit" id="preview-import-btn" className="btn btn-primary" disabled={importBusy}>
                    {importBusy ? 'Decrypting...' : 'Decrypt & Preview'}
                  </button>
                </div>
              </form>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="callout callout-accent">
                  <span>
                    Backup unlocked: <strong>{importPreview.loginCount}</strong> logins,{' '}
                    <strong>{importPreview.noteCount}</strong> notes,{' '}
                    <strong>{importPreview.folderCount}</strong> folders (
                    {importPreview.trashedCount} in trash).
                  </span>
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="import-mode-select">
                    Import Strategy
                  </label>
                  <select
                    id="import-mode-select"
                    className="select"
                    value={importMode}
                    onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}
                  >
                    <option value="merge">Merge without duplicates (Recommended)</option>
                    <option value="replace">Replace current vault items</option>
                  </select>
                </div>

                <div className="modal-footer">
                  <button type="button" className="btn" onClick={() => setImportPreview(null)}>
                    Back
                  </button>
                  <button
                    type="button"
                    id="commit-import-btn"
                    className="btn btn-primary"
                    disabled={importBusy}
                    onClick={() => void handleCommitImport()}
                  >
                    {importBusy ? 'Importing...' : 'Apply Import'}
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
                Reset Local Vault
              </h2>
            </div>
            <div className="callout callout-danger">
              <span>
                This permanently wipes the encrypted local database in this browser. Your Google
                Drive copy (if synced) is untouched.
              </span>
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="settings-reset-confirm">
                Type RESET to confirm
              </label>
              <input
                id="settings-reset-confirm"
                type="text"
                className="input mono"
                value={resetText}
                onChange={(e) => setResetText(e.target.value)}
                placeholder="RESET"
              />
            </div>
            <div className="modal-footer">
              <button type="button" className="btn" onClick={() => setShowResetModal(false)}>
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={resetText.trim().toUpperCase() !== 'RESET'}
                onClick={() => void resetLocalVault()}
              >
                Wipe Local Vault
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
