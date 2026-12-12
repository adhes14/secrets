import React, { useMemo, useState } from 'react';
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
    copySecret,
    updateEntry,
    softDeleteEntry,
    restoreEntry,
    permanentlyDeleteEntry,
  } = useVault();

  const [showPassword, setShowPassword] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [resolvingConflict, setResolvingConflict] = useState<VaultEntry | null>(null);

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
            Back to list
          </button>
        </div>
      )}

      {linkedConflictCopy && !entry.deletedAt && (
        <div className="callout callout-warning" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <AlertTriangle size={18} style={{ flexShrink: 0 }} />
            <span>
              {entry.conflictOf
                ? 'This is a conflict copy created during offline sync.'
                : 'An unresolved sync conflict copy exists for this item.'}
            </span>
          </div>
          <button
            type="button"
            id="review-conflict-btn"
            className="btn btn-sm"
            onClick={() => setResolvingConflict(linkedConflictCopy)}
          >
            Review Conflict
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
                  {entry.type === 'login' ? 'Login' : 'Secure Note'}
                </span>
                {folderName && <span className="badge badge-accent">{folderName}</span>}
                {entry.deletedAt && <span className="badge badge-danger">In Trash</span>}
                {entry.conflictOf && <span className="badge badge-warning">Conflict Copy</span>}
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
                  title={entry.favorite ? 'Remove from favorites' : 'Mark as favorite'}
                  aria-label={entry.favorite ? 'Remove from favorites' : 'Mark as favorite'}
                  onClick={toggleFavorite}
                >
                  <Star size={17} fill={entry.favorite ? 'currentColor' : 'none'} />
                </button>
                <button type="button" id="edit-entry-btn" className="btn btn-sm" onClick={onEdit}>
                  <Edit3 size={14} />
                  Edit
                </button>
                <button
                  type="button"
                  id="trash-entry-btn"
                  className="btn btn-sm"
                  onClick={() => void softDeleteEntry(entry.id)}
                >
                  <Trash2 size={14} />
                  Trash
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
                  Restore
                </button>
                <button
                  type="button"
                  id="delete-permanent-btn"
                  className="btn btn-sm btn-danger"
                  onClick={() => void permanentlyDeleteEntry(entry.id)}
                >
                  <Trash2 size={14} />
                  Delete Forever
                </button>
              </>
            )}
          </div>
        </div>

        {entry.type === 'login' && (
          <>
            <div className="secret-field">
              <div className="secret-field-top">
                <span className="secret-field-label">Username / Email</span>
              </div>
              <div className="secret-field-value">
                <span className="mono">{entry.username || '—'}</span>
                {entry.username && (
                  <button
                    type="button"
                    id="copy-username-btn"
                    className="btn btn-sm"
                    onClick={() => void copySecret(entry.username, 'Username', false)}
                  >
                    <Copy size={13} />
                    Copy
                  </button>
                )}
              </div>
            </div>

            <div className="secret-field">
              <div className="secret-field-top">
                <span className="secret-field-label">Password</span>
              </div>
              <div className="secret-field-value">
                <span className="mono" id="detail-password-value">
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
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      onClick={() => setShowPassword((v) => !v)}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                    <button
                      type="button"
                      id="copy-password-btn"
                      className="btn btn-sm btn-primary"
                      onClick={() => void copySecret(entry.password, 'Password', true)}
                    >
                      <Copy size={13} />
                      Copy
                    </button>
                  </div>
                )}
              </div>
              {entry.password && <StrengthMeter password={entry.password} />}
            </div>

            {entry.urls.length > 0 && (
              <div className="secret-field">
                <span className="secret-field-label">Websites</span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {entry.urls.map((url, idx) => {
                    const safeHref = /^https?:\/\//i.test(url) ? url : `https://${url}`;
                    return (
                      <div key={idx} className="secret-field-value">
                        <span className="mono" style={{ fontSize: 13 }}>
                          {url}
                        </span>
                        <div className="secret-field-actions">
                          <a
                            href={safeHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="icon-btn"
                            title="Open URL"
                            aria-label={`Open ${url}`}
                          >
                            <ExternalLink size={15} />
                          </a>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={`Copy ${url}`}
                            onClick={() => void copySecret(url, 'URL', false)}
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
                <span className="secret-field-label">Notes</span>
                <pre className="note-pre">{entry.notes}</pre>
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
                  Password History ({entry.passwordHistory.length})
                  {showHistory ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>

                {showHistory && (
                  <div className="history-list" style={{ marginTop: 10 }}>
                    {entry.passwordHistory.map((item, idx) => (
                      <div key={idx} className="history-item">
                        <div>
                          <div className="mono" style={{ fontSize: 13 }}>
                            {showPassword ? item.password : '••••••••••••'}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            Changed {new Date(item.changedAt).toLocaleString()}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => void copySecret(item.password, 'Previous password', true)}
                        >
                          <Copy size={12} />
                          Copy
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
              <span className="secret-field-label">Note Content</span>
              {entry.content && (
                <button
                  type="button"
                  id="copy-note-content-btn"
                  className="btn btn-sm"
                  onClick={() => void copySecret(entry.content, 'Note content', true)}
                >
                  <Copy size={13} />
                  Copy
                </button>
              )}
            </div>
            <pre className="note-pre">{entry.content || '—'}</pre>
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
          <span>Updated: {new Date(entry.updatedAt).toLocaleString()}</span>
          <span>Revision #{entry.revision}</span>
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
