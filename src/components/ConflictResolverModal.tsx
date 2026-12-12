import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { useVault } from '../state/VaultContext';
import type { VaultEntry } from '../types/vault';

interface ConflictResolverModalProps {
  conflictCopy: VaultEntry;
  primaryEntry: VaultEntry | undefined;
  onClose: () => void;
}

export const ConflictResolverModal: React.FC<ConflictResolverModalProps> = ({
  conflictCopy,
  primaryEntry,
  onClose,
}) => {
  const { resolveConflict } = useVault();
  const { t, formatDateTime } = useI18n();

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
              {t('conflict.title')}
            </h2>
          </div>
          <button type="button" className="icon-btn" aria-label={t('conflict.closeAria')} onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="callout callout-warning">
          <span>
            {conflictCopy.conflictReason === 'edit-vs-delete'
              ? t('conflict.editVsDeleteInfo')
              : t('conflict.concurrentEditInfo')}
          </span>
        </div>

        <div className="conflict-grid">
          <div className="conflict-col">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="badge badge-accent">{t('conflict.primaryVersion')}</span>
              {primaryEntry && (
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                  {formatDateTime(primaryEntry.updatedAt)}
                </span>
              )}
            </div>

            {primaryEntry ? (
              <>
                <div className={titleDiffers ? 'diff-highlight' : ''}>
                  <div className="secret-field-label">{t('conflict.fieldTitle')}</div>
                  <div>{primaryEntry.title}</div>
                </div>

                {primaryEntry.type === 'login' && (
                  <>
                    <div className={loginDiffers?.username ? 'diff-highlight' : ''}>
                      <div className="secret-field-label">{t('conflict.fieldUsername')}</div>
                      <div className="mono">{primaryEntry.username || '—'}</div>
                    </div>
                    <div className={loginDiffers?.password ? 'diff-highlight' : ''}>
                      <div className="secret-field-label">{t('conflict.fieldPassword')}</div>
                      <div className="mono">{primaryEntry.password || '—'}</div>
                    </div>
                    <div className={loginDiffers?.urls ? 'diff-highlight' : ''}>
                      <div className="secret-field-label">{t('conflict.fieldUrls')}</div>
                      <div className="mono" style={{ fontSize: 12 }}>
                        {primaryEntry.urls.join(', ') || '—'}
                      </div>
                    </div>
                    <div className={loginDiffers?.notes ? 'diff-highlight' : ''}>
                      <div className="secret-field-label">{t('conflict.fieldNotes')}</div>
                      <div style={{ whiteSpace: 'pre-wrap' }}>{primaryEntry.notes || '—'}</div>
                    </div>
                  </>
                )}

                {primaryEntry.type === 'note' && (
                  <div className={noteDiffers ? 'diff-highlight' : ''}>
                    <div className="secret-field-label">{t('conflict.fieldContent')}</div>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{primaryEntry.content || '—'}</div>
                  </div>
                )}
              </>
            ) : (
              <div style={{ color: 'var(--text-secondary)', fontSize: 13 }}>
                {t('conflict.originalMissing')}
              </div>
            )}
          </div>

          <div className="conflict-col">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="badge badge-warning">{t('conflict.conflictCopy')}</span>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                {formatDateTime(conflictCopy.updatedAt)}
              </span>
            </div>

            <div className={titleDiffers ? 'diff-highlight' : ''}>
              <div className="secret-field-label">{t('conflict.fieldTitle')}</div>
              <div>{conflictCopy.title}</div>
            </div>

            {conflictCopy.type === 'login' && (
              <>
                <div className={loginDiffers?.username ? 'diff-highlight' : ''}>
                  <div className="secret-field-label">{t('conflict.fieldUsername')}</div>
                  <div className="mono">{conflictCopy.username || '—'}</div>
                </div>
                <div className={loginDiffers?.password ? 'diff-highlight' : ''}>
                  <div className="secret-field-label">{t('conflict.fieldPassword')}</div>
                  <div className="mono">{conflictCopy.password || '—'}</div>
                </div>
                <div className={loginDiffers?.urls ? 'diff-highlight' : ''}>
                  <div className="secret-field-label">{t('conflict.fieldUrls')}</div>
                  <div className="mono" style={{ fontSize: 12 }}>
                    {conflictCopy.urls.join(', ') || '—'}
                  </div>
                </div>
                <div className={loginDiffers?.notes ? 'diff-highlight' : ''}>
                  <div className="secret-field-label">{t('conflict.fieldNotes')}</div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{conflictCopy.notes || '—'}</div>
                </div>
              </>
            )}

            {conflictCopy.type === 'note' && (
              <div className={noteDiffers ? 'diff-highlight' : ''}>
                <div className="secret-field-label">{t('conflict.fieldContent')}</div>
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
            {t('conflict.keepBoth')}
          </button>
          <button
            type="button"
            id="conflict-use-copy-btn"
            className="btn"
            onClick={() => void handleResolve('use-copy')}
          >
            {t('conflict.useCopy')}
          </button>
          <button
            type="button"
            id="conflict-keep-main-btn"
            className="btn btn-primary"
            onClick={() => void handleResolve('keep-main')}
          >
            {t('conflict.keepMain')}
          </button>
        </div>
      </div>
    </div>
  );
};
