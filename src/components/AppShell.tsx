import React, { useMemo, useState } from 'react';
import { Cloud, KeyRound, Lock, Menu, Settings, Shield, Sparkles } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { useVault } from '../state/VaultContext';
import { EntryDetail } from './EntryDetail';
import { EntryEditor } from './EntryEditor';
import { EntryList, type SortMode } from './EntryList';
import { GeneratorView } from './GeneratorView';
import { RemoteKeyChangeModal } from './RemoteKeyChangeModal';
import { SettingsView } from './SettingsView';
import { Sidebar, type AppSection, type VaultFilter } from './Sidebar';
import { SyncView } from './SyncView';

export const AppShell: React.FC = () => {
  const { vaultData, lockVault, emptyTrash } = useVault();
  const { t, language } = useI18n();

  const [section, setSection] = useState<AppSection>('vault');
  const [filter, setFilter] = useState<VaultFilter>({ kind: 'all' });
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('updated');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingMode, setEditingMode] = useState<'none' | 'create' | 'edit'>('none');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const filteredEntries = useMemo(() => {
    if (!vaultData) return [];
    const q = searchQuery.trim().toLowerCase();

    const matchesFilter = vaultData.entries.filter((entry) => {
      if (filter.kind === 'trash') {
        return Boolean(entry.deletedAt);
      }
      if (entry.deletedAt) return false;
      if (filter.kind === 'favorites') return entry.favorite;
      if (filter.kind === 'logins') return entry.type === 'login';
      if (filter.kind === 'notes') return entry.type === 'note';
      if (filter.kind === 'conflicts') return Boolean(entry.conflictOf);
      if (filter.kind === 'folder') return entry.folderId === filter.folderId;
      if (filter.kind === 'tag') return entry.tags.includes(filter.tag);
      return true;
    });

    const matchesSearch = q
      ? matchesFilter.filter((entry) => {
          if (entry.title.toLowerCase().includes(q)) return true;
          if (entry.tags.some((tItem) => tItem.toLowerCase().includes(q))) return true;
          if (entry.type === 'login') {
            return (
              entry.username.toLowerCase().includes(q) ||
              entry.urls.some((u) => u.toLowerCase().includes(q)) ||
              entry.notes.toLowerCase().includes(q)
            );
          }
          return entry.content.toLowerCase().includes(q);
        })
      : matchesFilter;

    return [...matchesSearch].sort((a, b) => {
      if (sortMode === 'title') {
        return a.title.localeCompare(b.title, language);
      }
      if (sortMode === 'favorites') {
        if (a.favorite !== b.favorite) return a.favorite ? -1 : 1;
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [filter, language, searchQuery, sortMode, vaultData]);

  const filterTitle = useMemo(() => {
    switch (filter.kind) {
      case 'favorites':
        return t('sidebar.favorites');
      case 'logins':
        return t('sidebar.logins');
      case 'notes':
        return t('sidebar.notes');
      case 'conflicts':
        return t('sidebar.conflicts');
      case 'trash':
        return t('sidebar.trash');
      case 'tag':
        return `#${filter.tag}`;
      case 'folder':
        return (
          vaultData?.folders.find((f) => f.id === filter.folderId)?.name ??
          t('sidebar.folderFallback')
        );
      default:
        return t('sidebar.allItems');
    }
  }, [filter, t, vaultData]);

  const selectedEntry = useMemo(() => {
    if (!vaultData || !selectedId) return null;
    return vaultData.entries.find((e) => e.id === selectedId) ?? null;
  }, [selectedId, vaultData]);

  const showMobileDetail =
    section !== 'vault' || editingMode !== 'none' || selectedEntry !== null;

  const renderMainPane = () => {
    if (section === 'generator') return <GeneratorView />;
    if (section === 'sync') return <SyncView />;
    if (section === 'settings') return <SettingsView />;

    if (editingMode === 'create') {
      return (
        <EntryEditor
          existingEntry={null}
          defaultFolderId={filter.kind === 'folder' ? filter.folderId : null}
          onDone={(savedId) => {
            setEditingMode('none');
            if (savedId) setSelectedId(savedId);
          }}
          onCancel={() => setEditingMode('none')}
        />
      );
    }

    if (editingMode === 'edit' && selectedEntry) {
      return (
        <EntryEditor
          existingEntry={selectedEntry}
          defaultFolderId={selectedEntry.folderId}
          onDone={(savedId) => {
            setEditingMode('none');
            if (savedId) setSelectedId(savedId);
          }}
          onCancel={() => setEditingMode('none')}
        />
      );
    }

    if (selectedEntry) {
      return (
        <EntryDetail
          entry={selectedEntry}
          onEdit={() => setEditingMode('edit')}
          onBackMobile={() => setSelectedId(null)}
        />
      );
    }

    return (
      <div className="empty-state" style={{ height: '100%' }}>
        <div className="empty-state-icon">
          <Shield size={24} />
        </div>
        <div style={{ fontWeight: 700, fontSize: 16, color: 'var(--text-primary)' }}>
          {t('shell.emptyTitle')}
        </div>
        <div style={{ maxWidth: 360 }}>
          {t('shell.emptyDescription')}
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setEditingMode('create')}
        >
          {t('shell.createNewItem')}
        </button>
      </div>
    );
  };

  return (
    <div className="app-shell">
      <header className="mobile-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            id="mobile-menu-toggle-btn"
            className="icon-btn"
            aria-label={t('shell.openMenuAria')}
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            <Menu size={20} />
          </button>
          <span style={{ fontWeight: 700, fontSize: 16 }}>{t('app.name')}</span>
        </div>
        <button type="button" className="btn btn-sm" onClick={lockVault}>
          <Lock size={13} />
          {t('sidebar.lock')}
        </button>
      </header>

      <div className={`app-body ${section !== 'vault' ? 'single-panel-mode' : ''}`}>
        <Sidebar
          section={section}
          filter={filter}
          mobileOpen={mobileMenuOpen}
          onSelectSection={(nextSection) => {
            setSection(nextSection);
            setEditingMode('none');
          }}
          onSelectFilter={(nextFilter) => {
            setFilter(nextFilter);
            setSelectedId(null);
            setEditingMode('none');
          }}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        {section === 'vault' && (
          <EntryList
            title={filterTitle}
            entries={filteredEntries}
            selectedId={selectedEntry?.id ?? null}
            searchQuery={searchQuery}
            sortMode={sortMode}
            onSearchChange={setSearchQuery}
            onSortChange={setSortMode}
            onSelectEntry={(id) => {
              setSelectedId(id);
              setEditingMode('none');
            }}
            onNewEntry={() => {
              setSelectedId(null);
              setEditingMode('create');
            }}
            isTrashFilter={filter.kind === 'trash'}
            onEmptyTrash={() => void emptyTrash()}
            mobileHidden={showMobileDetail}
          />
        )}

        <main className={`detail-pane ${section === 'vault' && !showMobileDetail ? 'mobile-hidden' : ''}`}>
          {renderMainPane()}
        </main>
      </div>

      <nav className="mobile-bottom-nav" aria-label={t('shell.mobileNavAria')}>
        <button
          type="button"
          className={`mobile-nav-btn ${section === 'vault' ? 'active' : ''}`}
          onClick={() => {
            setSection('vault');
            setEditingMode('none');
            setSelectedId(null);
          }}
        >
          <KeyRound size={18} />
          <span>{t('shell.mobileNavVault')}</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${section === 'generator' ? 'active' : ''}`}
          onClick={() => setSection('generator')}
        >
          <Sparkles size={18} />
          <span>{t('shell.mobileNavGenerator')}</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${section === 'sync' ? 'active' : ''}`}
          onClick={() => setSection('sync')}
        >
          <Cloud size={18} />
          <span>{t('shell.mobileNavSync')}</span>
        </button>
        <button
          type="button"
          className={`mobile-nav-btn ${section === 'settings' ? 'active' : ''}`}
          onClick={() => setSection('settings')}
        >
          <Settings size={18} />
          <span>{t('shell.mobileNavSettings')}</span>
        </button>
      </nav>

      <RemoteKeyChangeModal />
    </div>
  );
};
