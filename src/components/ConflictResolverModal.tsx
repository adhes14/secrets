import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useVault } from '../state/VaultContext';
import type { VaultEntry } from '../types/vault';

interface ConflictResolverModalProps {
  conflictCopy: VaultEntry;
  primaryEntry: VaultEntry | undefined;
  onClose: () => void;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export const ConflictResolverModal: React.FC<ConflictResolverModalProps> = ({
  conflictCopy,
  primaryEntry,
  onClose,
}) => {
  const { resolveConflict } = useVault();

  const handleResolve = async (resolution: 'keep-main' | 'use-copy' | 'keep-both') => {
    await resolveConflict(conflictCopy.id, resolution);
    onClose();
  };

  const titleDiffers = primaryEntry ? primaryEntry.title !== conflictCopy.title : false;
  const loginDiffers =
    primaryEntry?.type === 'login' && conflictCopy.type === 'login'
      ? {
          username: primaryEntry.username !== conflictCopy.username,
          password: primaryEntry.password !== conflictCopy.password,
          urls: primaryEntry.urls.join(', ') !== conflictCopy.urls.join(', '),
          notes: primaryEntry.notes !== conflictCopy.notes,
        }
      : null;

  const noteDiffers =
    primaryEntry?.type === 'note' && conflictCopy.type === 'note'
      ? primaryEntry.content !== conflictCopy.content
      : false;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="conflict-modal-title">
      <div className="modal-card modal-wide">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AlertTriangle size={20} style={{ color: 'var(--warning)' }} />
            <h2 id="conflict-modal-title" className="modal-title">
              Resolve Sync Conflict
            </h2>
          </div>
          <button type="button" className="icon-btn" aria-label="Close modal" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="callout callout-warning">
          <span>
            {conflictCopy.conflictReason === 'edit-vs-delete'
              ? 'This item was edited on one device while deleted on another. Secrets preserved both versions so nothing was lost.'
              : 'This item was edited offline on two devices before syncing. Compare both versions below and choose which to keep.'}
          </span>
        </div>

        <div className="conflict-grid">
          <div className="conflict-col">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="badge badge-accent">Primary Version (Newer)</span>
              {primaryEntry && (
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {formatDate(primaryEntry.updatedAt)}
                </span>
              )}
            </div>

            {primaryEntry ? (
              <>
                <div className={titleDiffers ? 'diff-highlight' : ''}>
                  <div className="secret-field-label">Title</div>
                  <div>{primaryEntry.title}</div>
                </div>

                {primaryEntry.type === 'login' && (
                  <>
                    <div className={loginDiffers?.username ? 'diff-highlight' : ''}>
                      <div className="secret-field-label">Username</div>
                      <div className="mono">{primaryEntry.username || '—'}</div>
                    </div>
                    <div className={loginDiffers?.password ? 'diff-highlight' : ''}>
                      <div className="secret-field-label">Password</div>
                      <div className="mono">{primaryEntry.password || '—'}</div>
                    </div>
                    <div className={loginDiffers?.urls ? 'diff-highlight' : ''}>
                      <div className="secret-field-label">URLs</div>
                      <div className="mono" style={{ fontSize: 12 }}>
                        {primaryEntry.urls.join(', ') || '—'}
                      </div>
                    </div>
                    <div className={loginDiffers?.notes ? 'diff-highlight' : ''}>
                      <div className="secret-field-label">Notes</div>
                      <div style={{ whiteSpace: 'pre-wrap' }}>{primaryEntry.notes || '—'}</div>
                    </div>
                  </>
                )}

                {primaryEntry.type === 'note' && (
                  <div className={noteDiffers ? 'diff-highlight' : ''}>
                    <div className="secret-field-label">Content</div>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{primaryEntry.content || '—'}</div>
                  </div>
                )}
              </>
            ) : (
              <div style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
                Original item is no longer present. You can promote this conflict copy into a
                regular item.
              </div>
            )}
          </div>

          <div className="conflict-col">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="badge badge-warning">Conflict Copy</span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {formatDate(conflictCopy.updatedAt)}
              </span>
            </div>

            <div className={titleDiffers ? 'diff-highlight' : ''}>
              <div className="secret-field-label">Title</div>
              <div>{conflictCopy.title}</div>
            </div>

            {conflictCopy.type === 'login' && (
              <>
                <div className={loginDiffers?.username ? 'diff-highlight' : ''}>
                  <div className="secret-field-label">Username</div>
                  <div className="mono">{conflictCopy.username || '—'}</div>
                </div>
                <div className={loginDiffers?.password ? 'diff-highlight' : ''}>
                  <div className="secret-field-label">Password</div>
                  <div className="mono">{conflictCopy.password || '—'}</div>
                </div>
                <div className={loginDiffers?.urls ? 'diff-highlight' : ''}>
                  <div className="secret-field-label">URLs</div>
                  <div className="mono" style={{ fontSize: 12 }}>
                    {conflictCopy.urls.join(', ') || '—'}
                  </div>
                </div>
                <div className={loginDiffers?.notes ? 'diff-highlight' : ''}>
                  <div className="secret-field-label">Notes</div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{conflictCopy.notes || '—'}</div>
                </div>
              </>
            )}

            {conflictCopy.type === 'note' && (
              <div className={noteDiffers ? 'diff-highlight' : ''}>
                <div className="secret-field-label">Content</div>
                <div style={{ whiteSpace: 'pre-wrap' }}>{conflictCopy.content || '—'}</div>
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            id="conflict-keep-both-btn"
            className="btn"
            onClick={() => void handleResolve('keep-both')}
          >
            Keep Both as Separate Items
          </button>
          <button
            type="button"
            id="conflict-use-copy-btn"
            className="btn"
            onClick={() => void handleResolve('use-copy')}
          >
            Replace Primary with Copy
          </button>
          <button
            type="button"
            id="conflict-keep-main-btn"
            className="btn btn-primary"
            onClick={() => void handleResolve('keep-main')}
          >
            Keep Primary & Discard Copy
          </button>
        </div>
      </div>
    </div>
  );
};
