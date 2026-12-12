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
        return 'Syncing...';
      case 'synced':
        return 'Synced';
      case 'queued':
        return 'Queued offline';
      case 'offline':
        return 'Offline';
      case 'needs_reauth':
        return 'Reconnect Drive';
      case 'conflict':
        return `${conflictCount} conflict(s)`;
      case 'error':
        return 'Sync error';
      default:
        return 'Local only';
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
      <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`} aria-label="Vault navigation">
        <div className="sidebar-header">
          <div className="sidebar-brand">
            <span className="sidebar-brand-icon" aria-hidden="true">
              <Shield size={16} />
            </span>
            <span>Secrets</span>
          </div>
          <button
            type="button"
            id="lock-vault-btn"
            className="btn btn-sm"
            onClick={lockVault}
            title="Lock vault immediately"
          >
            <Lock size={13} />
            Lock
          </button>
        </div>

        <div className="sidebar-scroll">
          <div>
            <div className="nav-section-title">Vault</div>
            <div className="nav-list">
              <button
                type="button"
                id="nav-filter-all"
                className={`nav-item ${section === 'vault' && filter.kind === 'all' ? 'active' : ''}`}
                onClick={() => pickFilter({ kind: 'all' })}
              >
                <span className="nav-item-left">
                  <KeyRound size={15} />
                  <span className="nav-item-label">All Items</span>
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
                  <span className="nav-item-label">Favorites</span>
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
                  <span className="nav-item-label">Logins</span>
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
                  <span className="nav-item-label">Secure Notes</span>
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
                    <span className="nav-item-label">Conflicts</span>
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
                  <span className="nav-item-label">Trash</span>
                </span>
                <span className="nav-count">{trashedCount}</span>
              </button>
            </div>
          </div>

          <div>
            <div className="nav-section-title">
              <span>Folders</span>
              <button
                type="button"
                id="new-folder-btn"
                className="icon-btn"
                style={{ width: 24, height: 24 }}
                aria-label="Create folder"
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
                  placeholder="Folder name"
                  autoFocus
                />
                <button type="submit" className="icon-btn" aria-label="Save folder">
                  <Check size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label="Cancel folder"
                  onClick={() => setCreatingFolder(false)}
                >
                  <X size={14} />
                </button>
              </form>
            )}

            <div className="nav-list">
              {folders.length === 0 ? (
                <div style={{ padding: '4px 10px', fontSize: 12, color: 'var(--text-muted)' }}>
                  No folders yet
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
                          aria-label="Confirm rename"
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
                          aria-label={`Rename ${folder.name}`}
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
                          aria-label={`Delete ${folder.name}`}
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
              <div className="nav-section-title">Tags</div>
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
                aria-label="Sync now"
                title="Sync now"
                disabled={syncStatus === 'syncing'}
                onClick={() => void syncNow()}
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
              Gen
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
              Sync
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
              Prefs
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
