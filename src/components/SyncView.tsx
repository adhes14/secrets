import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  History,
  RefreshCw,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { useVault } from '../state/VaultContext';
import type { DriveFileMeta } from '../types/sync';
import { GoogleDriveTutorial } from './GoogleDriveTutorial';

function renderRich(template: string, nodes: Record<string, React.ReactNode>): React.ReactNode {
  const parts = template.split(/(\{[a-zA-Z0-9_]+\})/g);
  return parts.map((part, idx) => {
    const match = /^\{([a-zA-Z0-9_]+)\}$/.exec(part);
    if (match && match[1] in nodes) {
      return <React.Fragment key={idx}>{nodes[match[1]]}</React.Fragment>;
    }
    return part;
  });
}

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
  const { t, formatDateTime, formatTime, translateError } = useI18n();

  const [clientIdDraft, setClientIdDraft] = useState(appPrefs.googleClientId || effectiveClientId);
  const [showGuide, setShowGuide] = useState(() => !effectiveClientId && !syncMeta.driveConnected);
  const clientIdInputRef = useRef<HTMLInputElement>(null);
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
    notify(t('sync.clientIdSaved'), 'success');
  };

  const handleFetchBackups = async () => {
    setLoadingBackups(true);
    try {
      const list = await listDriveDailyBackups();
      setBackups(list);
    } catch (err) {
      notify(translateError(err, 'sync.listBackupsFailed'), 'error');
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
      notify(translateError(err, 'sync.restoreBackupFailed'), 'error');
    } finally {
      setLoadingBackups(false);
    }
  };

  const handleMismatchAction = async (action: 'adopt' | 'merge') => {
    if (!mismatchPassword) {
      notify(t('sync.mismatchMissingPassword'), 'warning');
      return;
    }
    setMismatchBusy(true);
    try {
      if (action === 'adopt') await resolveVaultMismatchAdopt(mismatchPassword);
      else await resolveVaultMismatchMerge(mismatchPassword);
      setMismatchPassword('');
    } catch (err) {
      notify(translateError(err, 'sync.mismatchError'), 'error');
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
              {t('sync.title')}
            </h1>
            <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: 13 }}>
              {renderRich(t('sync.subtitle'), {
                folder: <code>appDataFolder</code>,
              })}
            </p>
          </div>
          <span className={`badge ${isOnline ? 'badge-success' : 'badge-warning'}`}>
            {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
            {isOnline ? t('common.online') : t('common.offline')}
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
            <span className="secret-field-label">{t('sync.driveStatusLabel')}</span>
            <strong>
              {!syncMeta.driveConnected
                ? t('sync.notConnected')
                : driveAuthenticated
                  ? t('sync.connected')
                  : t('sync.sessionExpired')}
            </strong>
          </div>
          <div className="secret-field">
            <span className="secret-field-label">{t('sync.offlineQueueLabel')}</span>
            <strong>
              {syncMeta.pendingChanges
                ? t('sync.pendingWithTime', {
                    time: syncMeta.queuedAt
                      ? formatTime(syncMeta.queuedAt)
                      : t('sync.queuedFallback'),
                  })
                : t('sync.upToDate')}
            </strong>
          </div>
          <div className="secret-field">
            <span className="secret-field-label">{t('sync.lastSyncedLabel')}</span>
            <strong>
              {syncMeta.lastSyncedAt ? formatDateTime(syncMeta.lastSyncedAt) : t('common.never')}
            </strong>
          </div>
          <div className="secret-field">
            <span className="secret-field-label">{t('sync.lastDailyBackupLabel')}</span>
            <strong>{syncMeta.lastDailyBackupDate ?? t('sync.noneYet')}</strong>
          </div>
        </div>

        {syncMeta.lastError && (
          <div className="callout callout-danger">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{translateError(new Error(syncMeta.lastError), 'sidebar.syncStatus.error')}</span>
          </div>
        )}

        <form onSubmit={handleSaveClientId} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label className="field-label" htmlFor="sync-google-client-id">
            {t('sync.clientIdLabel')}
          </label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              ref={clientIdInputRef}
              id="sync-google-client-id"
              type="text"
              className="input mono"
              style={{ flex: 1, minWidth: 220 }}
              value={clientIdDraft}
              onChange={(e) => setClientIdDraft(e.target.value)}
              placeholder="1234567890-abc.apps.googleusercontent.com"
            />
            <button type="submit" id="save-client-id-btn" className="btn">
              {t('sync.saveClientId')}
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
              onClick={() => void connectGoogleDrive(!syncMeta.driveConnected)}
            >
              <Cloud size={15} />
              {syncMeta.driveConnected ? t('sync.reconnectDrive') : t('sync.connectDrive')}
            </button>
          ) : (
            <button
              type="button"
              id="sync-now-btn"
              className="btn btn-primary"
              disabled={!isOnline || syncStatus === 'syncing'}
              onClick={() => void syncNow({ allowInteractiveReauth: true })}
            >
              <RefreshCw size={15} />
              {syncStatus === 'syncing' ? t('sync.syncing') : t('sync.syncNow')}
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
              {t('sync.disconnectDrive')}
            </button>
          )}
        </div>

        <div
          style={{
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: 14,
            marginTop: 4,
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <span className="field-label">{t('sync.autoSyncSectionTitle')}</span>

          <label className="checkbox-row" htmlFor="auto-sync-on-unlock-toggle">
            <input
              id="auto-sync-on-unlock-toggle"
              type="checkbox"
              checked={appPrefs.autoSyncOnUnlock}
              onChange={(e) => void updatePreferences({ autoSyncOnUnlock: e.target.checked })}
            />
            <span>{t('sync.autoSyncOnUnlockLabel')}</span>
          </label>
          <p style={{ margin: '-6px 0 0', fontSize: 12.5, color: 'var(--text-secondary)' }}>
            {t('sync.autoSyncOnUnlockHint')}
          </p>

          <div className="field-group">
            <label className="field-label" htmlFor="auto-sync-interval-select">
              {t('sync.autoSyncIntervalLabel')}
            </label>
            <select
              id="auto-sync-interval-select"
              className="select"
              disabled={!appPrefs.autoSyncOnUnlock}
              value={appPrefs.autoSyncMinIntervalMinutes}
              onChange={(e) =>
                void updatePreferences({ autoSyncMinIntervalMinutes: Number(e.target.value) })
              }
            >
              <option value={0}>{t('sync.intervalAlways')}</option>
              <option value={15}>{t('sync.interval15m')}</option>
              <option value={30}>{t('sync.interval30m')}</option>
              <option value={60}>{t('sync.interval1h')}</option>
              <option value={360}>{t('sync.interval6h')}</option>
              <option value={1440}>{t('sync.interval24h')}</option>
            </select>
            <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-secondary)' }}>
              {t('sync.autoSyncIntervalHint')}
            </p>
          </div>
        </div>
      </section>

      {vaultMismatch && (
        <section className="card" aria-labelledby="mismatch-title">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertTriangle size={20} style={{ color: 'var(--warning)' }} />
            <h2 id="mismatch-title" className="modal-title">
              {t('sync.mismatchTitle')}
            </h2>
          </div>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
            {renderRich(t('sync.mismatchBody'), {
              id: <code>{vaultMismatch.remoteEnvelope.vaultId}</code>,
            })}
          </p>
          <p style={{ margin: 0, fontSize: 12.5, color: 'var(--text-muted)' }}>
            {t('sync.mismatchMergeNote')}
          </p>
          <div className="field-group">
            <label className="field-label" htmlFor="mismatch-remote-password">
              {t('sync.mismatchPasswordLabel')}
            </label>
            <input
              id="mismatch-remote-password"
              type="password"
              className="input mono"
              value={mismatchPassword}
              onChange={(e) => setMismatchPassword(e.target.value)}
              placeholder={t('sync.mismatchPasswordPlaceholder')}
            />
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={mismatchBusy}
              onClick={() => void handleMismatchAction('merge')}
            >
              {t('sync.mismatchMergeBtn')}
            </button>
            <button
              type="button"
              className="btn"
              disabled={mismatchBusy}
              onClick={() => void handleMismatchAction('adopt')}
            >
              {t('sync.mismatchAdoptBtn')}
            </button>
            <button type="button" className="btn btn-ghost" onClick={dismissVaultMismatch}>
              {t('common.cancel')}
            </button>
          </div>
        </section>
      )}

      <section className="card" aria-labelledby="daily-backups-title">
        <div className="detail-header">
          <div>
            <h2 id="daily-backups-title" className="modal-title">
              {t('sync.snapshotsTitle')}
            </h2>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
              {t('sync.snapshotsSubtitle')}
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
            {loadingBackups ? t('common.loading') : t('sync.loadSnapshots')}
          </button>
        </div>

        {backups && backups.length === 0 && (
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            {t('sync.noSnapshots')}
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
                    {t('sync.snapshotModified', { date: formatDateTime(b.modifiedTime) })}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setRestoringBackup(b)}
                >
                  {t('common.restore')}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="toggle-oauth-guide-btn">
        <button
          type="button"
          id="toggle-oauth-guide-btn"
          className="tutorial-toggle-btn"
          aria-expanded={showGuide}
          onClick={() => setShowGuide((v) => !v)}
        >
          <span className="tutorial-toggle-left">
            <span className="tutorial-toggle-icon" aria-hidden="true">
              <BookOpen size={17} />
            </span>
            <span>
              <span className="tutorial-toggle-title">{t('sync.oauthGuideToggle')}</span>
              <span className="tutorial-toggle-sub">{t('sync.oauthGuideSubtext')}</span>
            </span>
          </span>
          {showGuide ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
        </button>

        {showGuide && (
          <GoogleDriveTutorial
            connectButtonLabel={
              syncMeta.driveConnected ? t('sync.reconnectDrive') : t('sync.connectDrive')
            }
            onGoToInput={() => {
              const input = clientIdInputRef.current;
              if (input) {
                input.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
                input.focus();
              }
            }}
          />
        )}
      </section>

      {restoringBackup && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <form className="modal-card" onSubmit={handleRestoreBackup}>
            <div className="modal-header">
              <h2 className="modal-title">
                {t('sync.restoreSnapshotTitle', { name: restoringBackup.name })}
              </h2>
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="daily-backup-password">
                {t('sync.snapshotPasswordLabel')}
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
                {t('sync.snapshotModeLabel')}
              </label>
              <select
                id="daily-backup-mode"
                className="select"
                value={restoreMode}
                onChange={(e) => setRestoreMode(e.target.value as 'merge' | 'replace')}
              >
                <option value="merge">{t('sync.snapshotModeMerge')}</option>
                <option value="replace">{t('sync.snapshotModeReplace')}</option>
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
                {t('common.cancel')}
              </button>
              <button type="submit" className="btn btn-primary" disabled={loadingBackups}>
                {t('sync.restoreSnapshotBtn')}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
