import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  History,
  RotateCcw,
  Star,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { sanitizeExternalUrl } from '../security/runtimeGuard';
import { useVault } from '../state/VaultContext';
import type { VaultEntry } from '../types/vault';
import { ConflictResolverModal } from './ConflictResolverModal';
import { StrengthMeter } from './StrengthMeter';

interface EntryDetailProps {
  entry: VaultEntry;
  onEdit: () => void;
  onBackMobile?: () => void;
}

export const EntryDetail: React.FC<EntryDetailProps> = ({ entry, onEdit, onBackMobile }) => {
  const {
    vaultData,
    appPrefs,
    copySecret,
    updateEntry,
    softDeleteEntry,
    restoreEntry,
    permanentlyDeleteEntry,
  } = useVault();
  const { t, formatDateTime } = useI18n();

  const [showPassword, setShowPassword] = useState(false);
  const [showLoginNotes, setShowLoginNotes] = useState(false);
  const [showNoteContent, setShowNoteContent] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [resolvingConflict, setResolvingConflict] = useState<VaultEntry | null>(null);

  const hideAllSecrets = useCallback(() => {
    setShowPassword(false);
    setShowLoginNotes(false);
    setShowNoteContent(false);
  }, []);

  // Reset all secret visibility flags when switching between entries
  useEffect(() => {
    hideAllSecrets();
    setShowHistory(false);
  }, [entry.id, hideAllSecrets]);

  const anySecretVisible = showPassword || showLoginNotes || showNoteContent;

  // Auto-hide revealed secrets after configured timeout and immediately on blur/hidden
  useEffect(() => {
    if (!anySecretVisible) return undefined;

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hideAllSecrets();
      }
    };

    window.addEventListener('blur', hideAllSecrets);
    document.addEventListener('visibilitychange', onVisibility);

    let timer: number | null = null;
    if (appPrefs.autoHideSecretsSeconds > 0) {
      timer = window.setTimeout(hideAllSecrets, appPrefs.autoHideSecretsSeconds * 1000);
    }

    return () => {
      window.removeEventListener('blur', hideAllSecrets);
      document.removeEventListener('visibilitychange', onVisibility);
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    };
  }, [anySecretVisible, appPrefs.autoHideSecretsSeconds, hideAllSecrets]);

  const folderName = useMemo(() => {
    if (!entry.folderId || !vaultData) return null;
    return vaultData.folders.find((f) => f.id === entry.folderId && !f.deletedAt)?.name ?? null;
  }, [entry.folderId, vaultData]);

  // Conflict copy attached to this primary entry, OR this entry itself if it's a conflict copy
  const linkedConflictCopy = useMemo(() => {
    if (!vaultData) return null;
    if (entry.conflictOf) return entry;
    return (
      vaultData.entries.find((e) => !e.deletedAt && e.conflictOf === entry.id) ?? null
    );
  }, [entry, vaultData]);

  const conflictPrimary = useMemo(() => {
    if (!linkedConflictCopy?.conflictOf || !vaultData) return undefined;
    return vaultData.entries.find((e) => e.id === linkedConflictCopy.conflictOf);
  }, [linkedConflictCopy, vaultData]);

  const toggleFavorite = () => {
    void updateEntry({ ...entry, favorite: !entry.favorite });
  };

  return (
    <div className="detail-container">
      {onBackMobile && (
        <div className="mobile-only">
          <button type="button" className="btn btn-ghost btn-sm" onClick={onBackMobile}>
            <ArrowLeft size={15} />
            {t('detail.backToList')}
          </button>
        </div>
      )}

      {linkedConflictCopy && !entry.deletedAt && (
        <div className="callout callout-warning" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <AlertTriangle size={18} style={{ flexShrink: 0 }} />
            <span>
              {entry.conflictOf
                ? t('detail.conflictCopyBanner')
                : t('detail.conflictMainBanner')}
            </span>
          </div>
          <button
            type="button"
            id="review-conflict-btn"
            className="btn btn-sm"
            onClick={() => setResolvingConflict(linkedConflictCopy)}
          >
            {t('detail.reviewConflict')}
          </button>
        </div>
      )}

      <article className="card">
        <div className="detail-header">
          <div className="detail-title-group">
            <div className="detail-avatar" aria-hidden="true">
              {(entry.title || '?').slice(0, 1).toUpperCase()}
            </div>
            <div>
              <h1 className="detail-title">{entry.title}</h1>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                <span className="badge badge-neutral">
                  {entry.type === 'login' ? t('detail.badgeLogin') : t('detail.badgeNote')}
                </span>
                {folderName && <span className="badge badge-accent">{folderName}</span>}
                {entry.deletedAt && <span className="badge badge-danger">{t('detail.badgeInTrash')}</span>}
                {entry.conflictOf && <span className="badge badge-warning">{t('detail.badgeConflictCopy')}</span>}
              </div>
            </div>
          </div>

          <div className="detail-actions">
            {!entry.deletedAt ? (
              <>
                <button
                  type="button"
                  id="toggle-favorite-btn"
                  className={`icon-btn ${entry.favorite ? 'active-star' : ''}`}
                  title={entry.favorite ? t('detail.favoriteRemove') : t('detail.favoriteAdd')}
                  aria-label={entry.favorite ? t('detail.favoriteRemove') : t('detail.favoriteAdd')}
                  onClick={toggleFavorite}
                >
                  <Star size={17} fill={entry.favorite ? 'currentColor' : 'none'} />
                </button>
                <button type="button" id="edit-entry-btn" className="btn btn-sm" onClick={onEdit}>
                  <Edit3 size={14} />
                  {t('common.edit')}
                </button>
                <button
                  type="button"
                  id="trash-entry-btn"
                  className="btn btn-sm"
                  onClick={() => void softDeleteEntry(entry.id)}
                >
                  <Trash2 size={14} />
                  {t('detail.trash')}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  id="restore-entry-btn"
                  className="btn btn-sm btn-primary"
                  onClick={() => void restoreEntry(entry.id)}
                >
                  <RotateCcw size={14} />
                  {t('common.restore')}
                </button>
                <button
                  type="button"
                  id="delete-permanent-btn"
                  className="btn btn-sm btn-danger"
                  onClick={() => void permanentlyDeleteEntry(entry.id)}
                >
                  <Trash2 size={14} />
                  {t('detail.deleteForever')}
                </button>
              </>
            )}
          </div>
        </div>

        {entry.type === 'login' && (
          <>
            <div className="secret-field">
              <div className="secret-field-top">
                <span className="secret-field-label">{t('detail.usernameEmail')}</span>
              </div>
              <div className="secret-field-value">
                <span className="mono">{entry.username || '—'}</span>
                {entry.username && (
                  <button
                    type="button"
                    id="copy-username-btn"
                    className="btn btn-sm"
                    onClick={() => void copySecret(entry.username, t('detail.copyLabelUsername'), false)}
                  >
                    <Copy size={13} />
                    {t('common.copy')}
                  </button>
                )}
              </div>
            </div>

            <div className="secret-field">
              <div className="secret-field-top">
                <span className="secret-field-label">{t('detail.password')}</span>
              </div>
              <div className="secret-field-value">
                <span
                  className={`mono ${entry.password && !showPassword ? 'secret-masked' : ''}`}
                  id="detail-password-value"
                >
                  {entry.password
                    ? showPassword
                      ? entry.password
                      : '••••••••••••••••'
                    : '—'}
                </span>
                {entry.password && (
                  <div className="secret-field-actions">
                    <button
                      type="button"
                      id="toggle-password-visibility-btn"
                      className="icon-btn"
                      aria-label={showPassword ? t('common.hidePassword') : t('common.showPassword')}
                      onClick={() => setShowPassword((v) => !v)}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                    <button
                      type="button"
                      id="copy-password-btn"
                      className="btn btn-sm btn-primary"
                      onClick={() => void copySecret(entry.password, t('detail.copyLabelPassword'), true)}
                    >
                      <Copy size={13} />
                      {t('common.copy')}
                    </button>
                  </div>
                )}
              </div>
              {entry.password && <StrengthMeter password={entry.password} />}
            </div>

            {entry.urls.length > 0 && (
              <div className="secret-field">
                <span className="secret-field-label">{t('detail.websites')}</span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {entry.urls.map((url, idx) => {
                    const safeHref = sanitizeExternalUrl(url);
                    return (
                      <div key={idx} className="secret-field-value">
                        <span className="mono" style={{ fontSize: 13 }}>
                          {url}
                        </span>
                        <div className="secret-field-actions">
                          {safeHref && (
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="icon-btn"
                              title={t('detail.openUrlTitle')}
                              aria-label={t('detail.openUrlAria', { url })}
                            >
                              <ExternalLink size={15} />
                            </a>
                          )}
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={t('detail.copyUrlAria', { url })}
                            onClick={() => void copySecret(url, t('detail.copyLabelUrl'), false)}
                          >
                            <Copy size={15} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {entry.notes && (
              <div className="secret-field">
                <div className="secret-field-top">
                  <span className="secret-field-label">{t('detail.notes')}</span>
                  <div className="secret-field-actions">
                    <button
                      type="button"
                      id="toggle-login-notes-visibility-btn"
                      className="icon-btn"
                      aria-label={showLoginNotes ? t('detail.hideNotes') : t('detail.showNotes')}
                      onClick={() => setShowLoginNotes((v) => !v)}
                    >
                      {showLoginNotes ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
                <pre
                  id="detail-login-notes-value"
                  className={`note-pre ${showLoginNotes ? '' : 'secret-masked'}`}
                >
                  {showLoginNotes ? entry.notes : '••••••••••••••••'}
                </pre>
              </div>
            )}

            {entry.passwordHistory.length > 0 && (
              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 12 }}>
                <button
                  type="button"
                  id="toggle-password-history-btn"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowHistory((v) => !v)}
                >
                  <History size={14} />
                  {t('detail.passwordHistory', { count: entry.passwordHistory.length })}
                  {showHistory ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>

                {showHistory && (
                  <div className="history-list" style={{ marginTop: 10 }}>
                    {entry.passwordHistory.map((item, idx) => (
                      <div key={idx} className="history-item">
                        <div>
                          <div
                            className={`mono ${showPassword ? '' : 'secret-masked'}`}
                            style={{ fontSize: 13 }}
                          >
                            {showPassword ? item.password : '••••••••••••'}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {t('detail.changedAt', { date: formatDateTime(item.changedAt) })}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            void copySecret(item.password, t('detail.copyLabelPrevPassword'), true)
                          }
                        >
                          <Copy size={12} />
                          {t('common.copy')}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {entry.type === 'note' && (
          <div className="secret-field">
            <div className="secret-field-top">
              <span className="secret-field-label">{t('detail.noteContent')}</span>
              {entry.content && (
                <div className="secret-field-actions">
                  <button
                    type="button"
                    id="toggle-note-content-visibility-btn"
                    className="icon-btn"
                    aria-label={showNoteContent ? t('detail.hideNoteContent') : t('detail.showNoteContent')}
                    onClick={() => setShowNoteContent((v) => !v)}
                  >
                    {showNoteContent ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                  <button
                    type="button"
                    id="copy-note-content-btn"
                    className="btn btn-sm"
                    onClick={() =>
                      void copySecret(entry.content, t('detail.copyLabelNoteContent'), true)
                    }
                  >
                    <Copy size={13} />
                    {t('common.copy')}
                  </button>
                </div>
              )}
            </div>
            <pre
              id="detail-note-content-value"
              className={`note-pre ${entry.content && !showNoteContent ? 'secret-masked' : ''}`}
            >
              {entry.content
                ? showNoteContent
                  ? entry.content
                  : '••••••••••••••••'
                : '—'}
            </pre>
          </div>
        )}

        {entry.tags.length > 0 && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {entry.tags.map((tag) => (
              <span key={tag} className="badge badge-neutral">
                #{tag}
              </span>
            ))}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            fontSize: 11.5,
            color: 'var(--text-muted)',
            borderTop: '1px solid var(--border-subtle)',
            paddingTop: 12,
          }}
        >
          <span>{t('detail.updatedAt', { date: formatDateTime(entry.updatedAt) })}</span>
          <span>{t('detail.revision', { revision: entry.revision })}</span>
        </div>
      </article>

      {resolvingConflict && (
        <ConflictResolverModal
          conflictCopy={resolvingConflict}
          primaryEntry={conflictPrimary}
          onClose={() => setResolvingConflict(null)}
        />
      )}
    </div>
  );
};
