import React from 'react';
import { AlertTriangle, FileText, KeyRound, Plus, Search, Star, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import type { VaultEntry } from '../types/vault';

export type SortMode = 'updated' | 'title' | 'favorites';

interface EntryListProps {
  title: string;
  entries: VaultEntry[];
  selectedId: string | null;
  searchQuery: string;
  sortMode: SortMode;
  onSearchChange: (q: string) => void;
  onSortChange: (mode: SortMode) => void;
  onSelectEntry: (id: string) => void;
  onNewEntry: () => void;
  isTrashFilter?: boolean;
  onEmptyTrash?: () => void;
  mobileHidden?: boolean;
}

export const EntryList: React.FC<EntryListProps> = ({
  title,
  entries,
  selectedId,
  searchQuery,
  sortMode,
  onSearchChange,
  onSortChange,
  onSelectEntry,
  onNewEntry,
  isTrashFilter = false,
  onEmptyTrash,
  mobileHidden = false,
}) => {
  const { t } = useI18n();

  return (
    <section className={`list-pane ${mobileHidden ? 'mobile-hidden' : ''}`} aria-label={title}>
      <div className="list-header">
        <div className="list-header-top">
          <h2 className="pane-title">
            {title} <span style={{ fontWeight: 500, color: 'var(--text-muted)' }}>({entries.length})</span>
          </h2>
          {isTrashFilter && entries.length > 0 && onEmptyTrash ? (
            <button
              type="button"
              id="empty-trash-btn"
              className="btn btn-sm btn-danger"
              onClick={onEmptyTrash}
            >
              <Trash2 size={13} />
              {t('list.emptyTrash')}
            </button>
          ) : (
            <button
              type="button"
              id="new-entry-btn"
              className="btn btn-sm btn-primary"
              onClick={onNewEntry}
            >
              <Plus size={14} />
              {t('list.newItem')}
            </button>
          )}
        </div>

        <div className="list-controls">
          <div className="search-box">
            <Search size={15} />
            <input
              id="vault-search-input"
              type="search"
              className="input"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t('list.searchPlaceholder')}
              aria-label={t('list.searchAria')}
            />
          </div>
          <select
            id="vault-sort-select"
            className="select"
            style={{ width: 'auto', minWidth: 118 }}
            value={sortMode}
            onChange={(e) => onSortChange(e.target.value as SortMode)}
            aria-label={t('list.sortAria')}
          >
            <option value="updated">{t('list.sortRecent')}</option>
            <option value="title">{t('list.sortTitle')}</option>
            <option value="favorites">{t('list.sortFavorites')}</option>
          </select>
        </div>
      </div>

      <div className="list-scroll" role="listbox" aria-label={t('list.entriesAria')}>
        {entries.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <KeyRound size={22} />
            </div>
            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
              {searchQuery ? t('list.emptySearchTitle') : t('list.emptyVaultTitle')}
            </div>
            <div style={{ fontSize: 12.5 }}>
              {searchQuery ? t('list.emptySearchBody') : t('list.emptyVaultBody')}
            </div>
            {!searchQuery && !isTrashFilter && (
              <button type="button" className="btn btn-sm btn-primary" onClick={onNewEntry}>
                <Plus size={14} />
                {t('list.createFirstItem')}
              </button>
            )}
          </div>
        ) : (
          entries.map((entry) => {
            const isSelected = entry.id === selectedId;
            const subtitle =
              entry.type === 'login'
                ? entry.username || entry.urls[0] || t('list.typeLogin')
                : t('list.typeNote');

            return (
              <button
                key={entry.id}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`entry-row ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelectEntry(entry.id)}
              >
                <div className="entry-avatar" aria-hidden="true">
                  {entry.type === 'note' ? (
                    <FileText size={16} />
                  ) : (
                    (entry.title || '?').slice(0, 1).toUpperCase()
                  )}
                </div>
                <div className="entry-row-main">
                  <div className="entry-row-title">{entry.title}</div>
                  <div className="entry-row-sub">{subtitle}</div>
                </div>
                <div className="entry-row-flags">
                  {entry.conflictOf && (
                    <AlertTriangle
                      size={14}
                      style={{ color: 'var(--warning)' }}
                      aria-label={t('list.conflictAria')}
                    />
                  )}
                  {entry.favorite && (
                    <Star
                      size={14}
                      style={{ color: 'var(--warning)' }}
                      fill="currentColor"
                      aria-label={t('list.favoriteAria')}
                    />
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </section>
  );
};
