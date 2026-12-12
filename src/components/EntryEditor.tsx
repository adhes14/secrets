import React, { useState } from 'react';
import { Eye, EyeOff, Plus, Sparkles, X } from 'lucide-react';
import { useVault } from '../state/VaultContext';
import type { VaultEntry } from '../types/vault';
import { GeneratorView } from './GeneratorView';
import { StrengthMeter } from './StrengthMeter';

interface EntryEditorProps {
  existingEntry: VaultEntry | null;
  defaultFolderId: string | null;
  onDone: (savedId?: string) => void;
  onCancel: () => void;
}

export const EntryEditor: React.FC<EntryEditorProps> = ({
  existingEntry,
  defaultFolderId,
  onDone,
  onCancel,
}) => {
  const { vaultData, createEntry, updateEntry } = useVault();

  const [type, setType] = useState<'login' | 'note'>(existingEntry?.type ?? 'login');
  const [title, setTitle] = useState(existingEntry?.title ?? '');
  const [favorite, setFavorite] = useState(existingEntry?.favorite ?? false);
  const [folderId, setFolderId] = useState<string>(existingEntry?.folderId ?? defaultFolderId ?? '');
  const [tagsText, setTagsText] = useState(existingEntry?.tags.join(', ') ?? '');

  // Login fields
  const [username, setUsername] = useState(
    existingEntry?.type === 'login' ? existingEntry.username : ''
  );
  const [password, setPassword] = useState(
    existingEntry?.type === 'login' ? existingEntry.password : ''
  );
  const [showPassword, setShowPassword] = useState(false);
  const [urls, setUrls] = useState<string[]>(
    existingEntry?.type === 'login' && existingEntry.urls.length > 0 ? existingEntry.urls : ['']
  );
  const [notes, setNotes] = useState(existingEntry?.type === 'login' ? existingEntry.notes : '');

  // Note fields
  const [content, setContent] = useState(
    existingEntry?.type === 'note' ? existingEntry.content : ''
  );

  const [showInlineGenerator, setShowInlineGenerator] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const folders = vaultData?.folders.filter((f) => !f.deletedAt) ?? [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('Title is required.');
      return;
    }

    const parsedTags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    setSaving(true);
    try {
      if (!existingEntry) {
        if (type === 'login') {
          const created = await createEntry({
            type: 'login',
            title,
            username,
            password,
            urls,
            notes,
            folderId: folderId || null,
            tags: parsedTags,
            favorite,
          });
          onDone(created.id);
        } else {
          const created = await createEntry({
            type: 'note',
            title,
            content,
            folderId: folderId || null,
            tags: parsedTags,
            favorite,
          });
          onDone(created.id);
        }
      } else if (existingEntry.type === 'login') {
        await updateEntry({
          ...existingEntry,
          title,
          username,
          password,
          urls,
          notes,
          folderId: folderId || null,
          tags: parsedTags,
          favorite,
        });
        onDone(existingEntry.id);
      } else {
        await updateEntry({
          ...existingEntry,
          title,
          content,
          folderId: folderId || null,
          tags: parsedTags,
          favorite,
        });
        onDone(existingEntry.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save entry.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="detail-container">
      <form className="card" onSubmit={handleSubmit}>
        <div className="detail-header">
          <h1 className="detail-title" style={{ margin: 0 }}>
            {existingEntry ? `Edit "${existingEntry.title}"` : 'New Vault Item'}
          </h1>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
            Cancel
          </button>
        </div>

        {!existingEntry && (
          <div className="tab-strip" role="tablist" aria-label="Item type">
            <button
              type="button"
              role="tab"
              id="editor-type-login"
              aria-selected={type === 'login'}
              className={`tab-btn ${type === 'login' ? 'active' : ''}`}
              onClick={() => setType('login')}
            >
              Login Credential
            </button>
            <button
              type="button"
              role="tab"
              id="editor-type-note"
              aria-selected={type === 'note'}
              className={`tab-btn ${type === 'note' ? 'active' : ''}`}
              onClick={() => setType('note')}
            >
              Secure Note
            </button>
          </div>
        )}

        {error && (
          <div className="callout callout-danger" role="alert">
            <span>{error}</span>
          </div>
        )}

        <div className="field-group">
          <label className="field-label" htmlFor="entry-title-input">
            Title
          </label>
          <input
            id="entry-title-input"
            type="text"
            className="input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={type === 'login' ? 'e.g. GitHub, Gmail, Bank' : 'e.g. Recovery Codes'}
            required
          />
        </div>

        {type === 'login' ? (
          <>
            <div className="field-group">
              <label className="field-label" htmlFor="entry-username-input">
                Username or Email
              </label>
              <input
                id="entry-username-input"
                type="text"
                className="input mono"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="name@example.com"
              />
            </div>

            <div className="field-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="field-label" htmlFor="entry-password-input">
                  Password
                </label>
                <button
                  type="button"
                  id="toggle-inline-generator-btn"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowInlineGenerator((v) => !v)}
                >
                  <Sparkles size={13} />
                  {showInlineGenerator ? 'Hide Generator' : 'Generate Strong Password'}
                </button>
              </div>
              <div className="input-with-action">
                <input
                  id="entry-password-input"
                  type={showPassword ? 'text' : 'password'}
                  className="input mono"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter or generate password"
                />
                <button
                  type="button"
                  className="input-trailing-btn"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {password && <StrengthMeter password={password} />}
            </div>

            {showInlineGenerator && (
              <GeneratorView
                compact
                onUsePassword={(pw) => {
                  setPassword(pw);
                  setShowPassword(true);
                  setShowInlineGenerator(false);
                }}
              />
            )}

            <div className="field-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="field-label">Website URLs</span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setUrls((prev) => [...prev, ''])}
                >
                  <Plus size={13} />
                  Add URL
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {urls.map((url, idx) => (
                  <div key={idx} style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="text"
                      className="input mono"
                      value={url}
                      onChange={(e) =>
                        setUrls((prev) => prev.map((u, i) => (i === idx ? e.target.value : u)))
                      }
                      placeholder="https://example.com"
                    />
                    {urls.length > 1 && (
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label="Remove URL"
                        onClick={() => setUrls((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <X size={15} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="entry-notes-input">
                Notes
              </label>
              <textarea
                id="entry-notes-input"
                className="textarea"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Security questions, account details, or extra notes..."
              />
            </div>
          </>
        ) : (
          <div className="field-group">
            <label className="field-label" htmlFor="entry-note-content-input">
              Secure Note Content
            </label>
            <textarea
              id="entry-note-content-input"
              className="textarea mono"
              style={{ minHeight: 180 }}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write encrypted recovery codes, keys, or private notes..."
            />
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
          <div className="field-group">
            <label className="field-label" htmlFor="entry-folder-select">
              Folder
            </label>
            <select
              id="entry-folder-select"
              className="select"
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
            >
              <option value="">No Folder</option>
              {folders.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folder.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="entry-tags-input">
              Tags (comma separated)
            </label>
            <input
              id="entry-tags-input"
              type="text"
              className="input"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="work, finance, 2fa"
            />
          </div>
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={favorite}
            onChange={(e) => setFavorite(e.target.checked)}
          />
          <span>Pin to Favorites</span>
        </label>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" id="save-entry-btn" className="btn btn-primary" disabled={saving}>
            {saving ? 'Encrypting...' : existingEntry ? 'Save Changes' : 'Save Item'}
          </button>
        </div>
      </form>
    </div>
  );
};
