import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  History,
  RefreshCw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useVault } from '../state/VaultContext';
import type { DriveFileMeta } from '../types/sync';

export const SyncView: React.FC = () => {
  const {
    syncMeta,
    syncStatus,
    appPrefs,
    effectiveClientId,
    isOnline,
    driveAuthenticated,
    vaultMismatch,
    updatePreferences,
    connectGoogleDrive,
    disconnectGoogleDrive,
    syncNow,
    resolveVaultMismatchAdopt,
    resolveVaultMismatchMerge,
    dismissVaultMismatch,
    listDriveDailyBackups,
    restoreDriveDailyBackup,
    notify,
  } = useVault();

  const [clientIdDraft, setClientIdDraft] = useState(appPrefs.googleClientId || effectiveClientId);
  const [showGuide, setShowGuide] = useState(false);
  const [mismatchPassword, setMismatchPassword] = useState('');
  const [mismatchBusy, setMismatchBusy] = useState(false);

  const [backups, setBackups] = useState<DriveFileMeta[] | null>(null);
  const [loadingBackups, setLoadingBackups] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState<DriveFileMeta | null>(null);
  const [backupPassword, setBackupPassword] = useState('');
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');

  const handleSaveClientId = async (e: React.FormEvent) => {
    e.preventDefault();
    await updatePreferences({ googleClientId: clientIdDraft.trim() });
    notify('Google OAuth Client ID saved.', 'success');
  };

  const handleFetchBackups = async () => {
    setLoadingBackups(true);
    try {
      const list = await listDriveDailyBackups();
      setBackups(list);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to list daily backups.', 'error');
    } finally {
      setLoadingBackups(false);
    }
  };

  const handleRestoreBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restoringBackup || !backupPassword) return;
    setLoadingBackups(true);
    try {
      await restoreDriveDailyBackup(restoringBackup.id, backupPassword, restoreMode);
      setRestoringBackup(null);
      setBackupPassword('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to restore backup.', 'error');
    } finally {
      setLoadingBackups(false);
    }
  };

  const handleMismatchAction = async (action: 'adopt' | 'merge') => {
    if (!mismatchPassword) {
      notify('Enter the master password for the Google Drive vault.', 'warning');
      return;
    }
    setMismatchBusy(true);
    try {
      if (action === 'adopt') await resolveVaultMismatchAdopt(mismatchPassword);
      else await resolveVaultMismatchMerge(mismatchPassword);
      setMismatchPassword('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not unlock remote Drive vault.', 'error');
    } finally {
      setMismatchBusy(false);
    }
  };

  return (
    <div className="detail-container">
      <section className="card" aria-labelledby="sync-page-title">
        <div className="detail-header">
          <div>
            <h1 id="sync-page-title" className="detail-title">
              Google Drive Sync
            </h1>
            <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: 13 }}>
              End-to-end encrypted sync in your private Google Drive <code>appDataFolder</code>.
            </p>
          </div>
          <span className={`badge ${isOnline ? 'badge-success' : 'badge-warning'}`}>
            {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
            {isOnline ? 'Online' : 'Offline'}
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
            gap: 10,
          }}
        >
          <div className="secret-field">
            <span className="secret-field-label">Drive Status</span>
            <strong>{syncMeta.driveConnected ? 'Connected' : 'Not Connected'}</strong>
          </div>
          <div className="secret-field">
            <span className="secret-field-label">Offline Queue</span>
            <strong>
              {syncMeta.pendingChanges
                ? `Pending (${syncMeta.queuedAt ? new Date(syncMeta.queuedAt).toLocaleTimeString() : 'queued'})`
                : 'Up to date'}
            </strong>
          </div>
          <div className="secret-field">
            <span className="secret-field-label">Last Synced</span>
            <strong>
              {syncMeta.lastSyncedAt ? new Date(syncMeta.lastSyncedAt).toLocaleString() : 'Never'}
            </strong>
          </div>
          <div className="secret-field">
            <span className="secret-field-label">Last Daily Backup</span>
            <strong>{syncMeta.lastDailyBackupDate ?? 'None yet'}</strong>
          </div>
        </div>

        {syncMeta.lastError && (
          <div className="callout callout-danger">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{syncMeta.lastError}</span>
          </div>
        )}

        <form onSubmit={handleSaveClientId} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label className="field-label" htmlFor="sync-google-client-id">
            Google OAuth 2.0 Web Client ID
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              id="sync-google-client-id"
              type="text"
              className="input mono"
              style={{ flex: 1, minWidth: 220 }}
              value={clientIdDraft}
              onChange={(e) => setClientIdDraft(e.target.value)}
              placeholder="1234567890-abc.apps.googleusercontent.com"
            />
            <button type="submit" id="save-client-id-btn" className="btn">
              Save Client ID
            </button>
          </div>
        </form>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {!syncMeta.driveConnected || !driveAuthenticated ? (
            <button
              type="button"
              id="connect-drive-btn"
              className="btn btn-primary"
              disabled={!isOnline || !effectiveClientId}
              onClick={() => void connectGoogleDrive(true)}
            >
              <Cloud size={15} />
              {syncMeta.driveConnected ? 'Reconnect Google Drive' : 'Connect Google Drive'}
            </button>
          ) : (
            <button
              type="button"
              id="sync-now-btn"
              className="btn btn-primary"
              disabled={!isOnline || syncStatus === 'syncing'}
              onClick={() => void syncNow()}
            >
              <RefreshCw size={15} />
              {syncStatus === 'syncing' ? 'Syncing...' : 'Sync Now'}
            </button>
          )}

          {syncMeta.driveConnected && (
            <button
              type="button"
              id="disconnect-drive-btn"
              className="btn"
              onClick={() => void disconnectGoogleDrive()}
            >
              <CloudOff size={15} />
              Disconnect Drive
            </button>
          )}
        </div>
      </section>

      {vaultMismatch && (
        <section className="card" aria-labelledby="mismatch-title">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertTriangle size={20} style={{ color: 'var(--warning)' }} />
            <h2 id="mismatch-title" className="modal-title">
              Different Vault Found in Google Drive
            </h2>
          </div>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
            Your Google Drive already stores another encrypted vault (ID:{' '}
            <code>{vaultMismatch.remoteEnvelope.vaultId}</code>). Enter its master password to either
            merge both vaults or replace your local vault with the Drive copy.
          </p>
          <div className="field-group">
            <label className="field-label" htmlFor="mismatch-remote-password">
              Remote Drive Vault Master Password
            </label>
            <input
              id="mismatch-remote-password"
              type="password"
              className="input mono"
              value={mismatchPassword}
              onChange={(e) => setMismatchPassword(e.target.value)}
              placeholder="Enter remote vault password"
            />
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={mismatchBusy}
              onClick={() => void handleMismatchAction('merge')}
            >
              Decrypt & Merge Both Vaults
            </button>
            <button
              type="button"
              className="btn"
              disabled={mismatchBusy}
              onClick={() => void handleMismatchAction('adopt')}
            >
              Adopt Drive Vault (Replace Local)
            </button>
            <button type="button" className="btn btn-ghost" onClick={dismissVaultMismatch}>
              Cancel
            </button>
          </div>
        </section>
      )}

      <section className="card" aria-labelledby="daily-backups-title">
        <div className="detail-header">
          <div>
            <h2 id="daily-backups-title" className="modal-title">
              Rolling 7-Day Encrypted Snapshots
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
              Automatic daily snapshots stored encrypted in Drive alongside your main vault.
            </p>
          </div>
          <button
            type="button"
            id="load-daily-backups-btn"
            className="btn btn-sm"
            disabled={!driveAuthenticated || !isOnline || loadingBackups}
            onClick={() => void handleFetchBackups()}
          >
            <History size={14} />
            {loadingBackups ? 'Loading...' : 'Load Snapshots'}
          </button>
        </div>

        {backups && backups.length === 0 && (
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            No daily snapshots found yet. Your first snapshot will be saved automatically on your
            next sync.
          </div>
        )}

        {backups && backups.length > 0 && (
          <div className="history-list">
            {backups.map((b) => (
              <div key={b.id} className="history-item">
                <div>
                  <div className="mono" style={{ fontSize: 13, fontWeight: 600 }}>
                    {b.name}
                  </div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    Modified {new Date(b.modifiedTime).toLocaleString()}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setRestoringBackup(b)}
                >
                  Restore
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <button
          type="button"
          id="toggle-oauth-guide-btn"
          className="btn btn-ghost"
          style={{ justifyContent: 'space-between' }}
          onClick={() => setShowGuide((v) => !v)}
        >
          <span>How to set up a free Google Cloud OAuth Client ID</span>
          {showGuide ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {showGuide && (
          <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, color: 'var(--text-secondary)' }}>
            <li>
              Open Google Cloud Console and create a new project (free tier, no billing required).
            </li>
            <li>
              Enable the <strong>Google Drive API</strong> under <em>APIs &amp; Services &rarr; Library</em>.
            </li>
            <li>
              Configure the <strong>OAuth consent screen</strong> (External), add the scope{' '}
              <code>https://www.googleapis.com/auth/drive.appdata</code>, and add your Google account
              under Test Users.
            </li>
            <li>
              Go to <em>Credentials &rarr; Create Credentials &rarr; OAuth client ID</em>, pick{' '}
              <strong>Web application</strong>, and add your app origin (for example{' '}
              <code>http://localhost:5173</code> or your static hosting domain) to{' '}
              <strong>Authorized JavaScript origins</strong>.
            </li>
            <li>Paste the generated Client ID above and click <strong>Connect Google Drive</strong>.</li>
          </ol>
        )}
      </section>

      {restoringBackup && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <form className="modal-card" onSubmit={handleRestoreBackup}>
            <div className="modal-header">
              <h2 className="modal-title">Restore {restoringBackup.name}</h2>
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="daily-backup-password">
                Snapshot Master Password
              </label>
              <input
                id="daily-backup-password"
                type="password"
                className="input mono"
                value={backupPassword}
                onChange={(e) => setBackupPassword(e.target.value)}
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="daily-backup-mode">
                Restore Mode
              </label>
              <select
                id="daily-backup-mode"
                className="select"
                value={restoreMode}
                onChange={(e) => setRestoreMode(e.target.value as 'merge' | 'replace')}
              >
                <option value="merge">Merge into current vault (recommended)</option>
                <option value="replace">Replace current vault</option>
              </select>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setRestoringBackup(null);
                  setBackupPassword('');
                }}
              >
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={loadingBackups}>
                Restore Snapshot
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
