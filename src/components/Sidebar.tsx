import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cloud,
  FileText,
  Folder,
  FolderPlus,
  KeyRound,
  Lock,
  Pencil,
  RefreshCw,
  Settings,
  Shield,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { useVault } from '../state/VaultContext';

export type VaultFilter =
  | { kind: 'all' }
  | { kind: 'favorites' }
  | { kind: 'logins' }
  | { kind: 'notes' }
  | { kind: 'conflicts' }
  | { kind: 'trash' }
  | { kind: 'folder'; folderId: string }
  | { kind: 'tag'; tag: string };

export type AppSection = 'vault' | 'generator' | 'sync' | 'settings';

interface SidebarProps {
  section: AppSection;
  filter: VaultFilter;
  mobileOpen: boolean;
  onSelectSection: (section: AppSection) => void;
  onSelectFilter: (filter: VaultFilter) => void;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  section,
  filter,
  mobileOpen,
  onSelectSection,
  onSelectFilter,
  onCloseMobile,
}) => {
  const {
    vaultData,
    syncStatus,
    syncMeta,
    lockVault,
    syncNow,
    createFolder,
    renameFolder,
    deleteFolder,
  } = useVault();
  const { t } = useI18n();

  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');

  const activeEntries = vaultData?.entries.filter((e) => !e.deletedAt) ?? [];
  const trashedCount = vaultData?.entries.filter((e) => Boolean(e.deletedAt)).length ?? 0;
  const conflictCount = activeEntries.filter((e) => Boolean(e.conflictOf)).length;
  const favoriteCount = activeEntries.filter((e) => e.favorite).length;
  const loginCount = activeEntries.filter((e) => e.type === 'login').length;
  const noteCount = activeEntries.filter((e) => e.type === 'note').length;

  const folders = vaultData?.folders.filter((f) => !f.deletedAt) ?? [];
  const allTags = Array.from(new Set(activeEntries.flatMap((e) => e.tags))).sort();

  const pickFilter = (next: VaultFilter) => {
    onSelectSection('vault');
    onSelectFilter(next);
    onCloseMobile();
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    await createFolder(newFolderName);
    setNewFolderName('');
    setCreatingFolder(false);
  };

  const handleSaveFolderRename = async (folderId: string) => {
    if (editingFolderName.trim()) {
      await renameFolder(folderId, editingFolderName);
    }
    setEditingFolderId(null);
  };

  const syncBadgeLabel = (() => {
    switch (syncStatus) {
      case 'syncing':
        return t('sidebar.syncStatus.syncing');
      case 'synced':
        return t('sidebar.syncStatus.synced');
      case 'queued':
        return t('sidebar.syncStatus.queued');
      case 'offline':
        return t('sidebar.syncStatus.offline');
      case 'needs_reauth':
        return t('sidebar.syncStatus.needsReauth');
      case 'conflict':
        return t('sidebar.syncStatus.conflict', { count: conflictCount });
      case 'error':
        return t('sidebar.syncStatus.error');
      default:
        return t('sidebar.syncStatus.localOnly');
    }
  })();

  const syncBadgeClass =
    syncStatus === 'synced'
      ? 'badge-success'
      : syncStatus === 'conflict' || syncStatus === 'queued' || syncStatus === 'needs_reauth'
        ? 'badge-warning'
        : syncStatus === 'error'
          ? 'badge-danger'
          : 'badge-neutral';

  return (
    <>
      {mobileOpen && (
        <div className="sidebar-backdrop" aria-hidden="true" onClick={onCloseMobile} />
      )}
      <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`} aria-label={t('sidebar.navAriaLabel')}>
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <span className="sidebar-brand-icon" aria-hidden="true">
              <Shield size={16} />
            </span>
            <span>{t('app.name')}</span>
          </div>
          <button
            type="button"
            id="lock-vault-btn"
            className="btn btn-sm"
            onClick={lockVault}
            title={t('sidebar.lockTitle')}
          >
            <Lock size={13} />
            {t('sidebar.lock')}
          </button>
        </div>

        <div className="sidebar-scroll">
          <div>
            <div className="nav-section-title">{t('sidebar.sectionVault')}</div>
            <div className="nav-list">
              <button
                type="button"
                id="nav-filter-all"
                className={`nav-item ${section === 'vault' && filter.kind === 'all' ? 'active' : ''}`}
                onClick={() => pickFilter({ kind: 'all' })}
              >
                <span className="nav-item-left">
                  <KeyRound size={15} />
                  <span className="nav-item-label">{t('sidebar.allItems')}</span>
                </span>
                <span className="nav-count">{activeEntries.length}</span>
              </button>

              <button
                type="button"
                id="nav-filter-favorites"
                className={`nav-item ${section === 'vault' && filter.kind === 'favorites' ? 'active' : ''}`}
                onClick={() => pickFilter({ kind: 'favorites' })}
              >
                <span className="nav-item-left">
                  <Star size={15} />
                  <span className="nav-item-label">{t('sidebar.favorites')}</span>
                </span>
                <span className="nav-count">{favoriteCount}</span>
              </button>

              <button
                type="button"
                id="nav-filter-logins"
                className={`nav-item ${section === 'vault' && filter.kind === 'logins' ? 'active' : ''}`}
                onClick={() => pickFilter({ kind: 'logins' })}
              >
                <span className="nav-item-left">
                  <KeyRound size={15} />
                  <span className="nav-item-label">{t('sidebar.logins')}</span>
                </span>
                <span className="nav-count">{loginCount}</span>
              </button>

              <button
                type="button"
                id="nav-filter-notes"
                className={`nav-item ${section === 'vault' && filter.kind === 'notes' ? 'active' : ''}`}
                onClick={() => pickFilter({ kind: 'notes' })}
              >
                <span className="nav-item-left">
                  <FileText size={15} />
                  <span className="nav-item-label">{t('sidebar.notes')}</span>
                </span>
                <span className="nav-count">{noteCount}</span>
              </button>

              {conflictCount > 0 && (
                <button
                  type="button"
                  id="nav-filter-conflicts"
                  className={`nav-item ${section === 'vault' && filter.kind === 'conflicts' ? 'active' : ''}`}
                  onClick={() => pickFilter({ kind: 'conflicts' })}
                >
                  <span className="nav-item-left" style={{ color: 'var(--warning)' }}>
                    <AlertTriangle size={15} />
                    <span className="nav-item-label">{t('sidebar.conflicts')}</span>
                  </span>
                  <span className="badge badge-warning">{conflictCount}</span>
                </button>
              )}

              <button
                type="button"
                id="nav-filter-trash"
                className={`nav-item ${section === 'vault' && filter.kind === 'trash' ? 'active' : ''}`}
                onClick={() => pickFilter({ kind: 'trash' })}
              >
                <span className="nav-item-left">
                  <Trash2 size={15} />
                  <span className="nav-item-label">{t('sidebar.trash')}</span>
                </span>
                <span className="nav-count">{trashedCount}</span>
              </button>
            </div>
          </div>

          <div>
            <div className="nav-section-title">
              <span>{t('sidebar.folders')}</span>
              <button
                type="button"
                id="new-folder-btn"
                className="icon-btn"
                style={{ width: 24, height: 24 }}
                aria-label={t('sidebar.createFolderAria')}
                onClick={() => setCreatingFolder((v) => !v)}
              >
                <FolderPlus size={14} />
              </button>
            </div>

            {creatingFolder && (
              <form
                onSubmit={handleCreateFolder}
                style={{ display: 'flex', gap: 4, marginBottom: 6, padding: '0 4px' }}
              >
                <input
                  id="new-folder-name-input"
                  type="text"
                  className="input"
                  style={{ padding: '5px 8px', fontSize: 12.5 }}
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder={t('sidebar.folderNamePlaceholder')}
                  autoFocus
                />
                <button type="submit" className="icon-btn" aria-label={t('sidebar.saveFolderAria')}>
                  <Check size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('sidebar.cancelFolderAria')}
                  onClick={() => setCreatingFolder(false)}
                >
                  <X size={14} />
                </button>
              </form>
            )}

            <div className="nav-list">
              {folders.length === 0 ? (
                <div style={{ padding: '4px 10px', fontSize: 12, color: 'var(--text-muted)' }}>
                  {t('sidebar.noFolders')}
                </div>
              ) : (
                folders.map((folder) => {
                  const count = activeEntries.filter((e) => e.folderId === folder.id).length;
                  const active =
                    section === 'vault' &&
                    filter.kind === 'folder' &&
                    filter.folderId === folder.id;

                  if (editingFolderId === folder.id) {
                    return (
                      <div key={folder.id} style={{ display: 'flex', gap: 4, padding: '2px 4px' }}>
                        <input
                          type="text"
                          className="input"
                          style={{ padding: '4px 8px', fontSize: 12.5 }}
                          value={editingFolderName}
                          onChange={(e) => setEditingFolderName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') void handleSaveFolderRename(folder.id);
                            if (e.key === 'Escape') setEditingFolderId(null);
                          }}
                          autoFocus
                        />
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={t('sidebar.confirmRenameAria')}
                          onClick={() => void handleSaveFolderRename(folder.id)}
                        >
                          <Check size={14} />
                        </button>
                      </div>
                    );
                  }

                  return (
                    <div key={folder.id} className="folder-row">
                      <button
                        type="button"
                        className={`nav-item ${active ? 'active' : ''}`}
                        onClick={() => pickFilter({ kind: 'folder', folderId: folder.id })}
                      >
                        <span className="nav-item-left">
                          <Folder size={15} />
                          <span className="nav-item-label">{folder.name}</span>
                        </span>
                        <span className="nav-count">{count}</span>
                      </button>
                      <div className="folder-actions">
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 24, height: 24 }}
                          aria-label={t('sidebar.renameFolderAria', { name: folder.name })}
                          onClick={() => {
                            setEditingFolderId(folder.id);
                            setEditingFolderName(folder.name);
                          }}
                        >
                          <Pencil size={12} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 24, height: 24 }}
                          aria-label={t('sidebar.deleteFolderAria', { name: folder.name })}
                          onClick={() => {
                            void deleteFolder(folder.id);
                            if (active) pickFilter({ kind: 'all' });
                          }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {allTags.length > 0 && (
            <div>
              <div className="nav-section-title">{t('sidebar.tags')}</div>
              <div className="tag-cloud">
                {allTags.map((tag) => {
                  const active =
                    section === 'vault' && filter.kind === 'tag' && filter.tag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      className={`tag-chip ${active ? 'active' : ''}`}
                      onClick={() => pickFilter({ kind: 'tag', tag })}
                    >
                      #{tag}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="sidebar-footer">
          <div className="sync-pill-row">
            <span className={`badge ${syncBadgeClass}`}>{syncBadgeLabel}</span>
            {syncMeta.driveConnected && (
              <button
                type="button"
                id="sidebar-sync-now-btn"
                className="icon-btn"
                style={{ width: 26, height: 26 }}
                aria-label={t('sidebar.syncNowAria')}
                title={t('sidebar.syncNowTitle')}
                disabled={syncStatus === 'syncing'}
                onClick={() => void syncNow({ allowInteractiveReauth: true })}
              >
                <RefreshCw size={14} />
              </button>
            )}
          </div>

          <div className="sidebar-footer-actions">
            <button
              type="button"
              id="nav-generator-btn"
              className={`btn btn-sm ${section === 'generator' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => {
                onSelectSection('generator');
                onCloseMobile();
              }}
            >
              <Sparkles size={13} />
              {t('sidebar.navGenShort')}
            </button>
            <button
              type="button"
              id="nav-sync-btn"
              className={`btn btn-sm ${section === 'sync' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => {
                onSelectSection('sync');
                onCloseMobile();
              }}
            >
              <Cloud size={13} />
              {t('sidebar.navSyncShort')}
            </button>
            <button
              type="button"
              id="nav-settings-btn"
              className={`btn btn-sm ${section === 'settings' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => {
                onSelectSection('settings');
                onCloseMobile();
              }}
            >
              <Settings size={13} />
              {t('sidebar.navPrefsShort')}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
