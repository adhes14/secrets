// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nContext';
import { DEFAULT_APP_PREFERENCES, type LoginEntry, type NoteEntry } from '../types/vault';
import { EntryDetail } from './EntryDetail';

const mockAppPrefs = {
  ...DEFAULT_APP_PREFERENCES,
  language: 'en' as const,
  autoHideSecretsSeconds: 15,
};

vi.mock('../state/VaultContext', () => ({
  useVault: () => ({
    vaultData: { entries: [], folders: [], settings: { generator: {} }, updatedAt: '' },
    appPrefs: mockAppPrefs,
    resolvedLanguage: 'en',
    updatePreferences: vi.fn(),
    copySecret: vi.fn().mockResolvedValue(undefined),
    updateEntry: vi.fn().mockResolvedValue(undefined),
    softDeleteEntry: vi.fn().mockResolvedValue(undefined),
    restoreEntry: vi.fn().mockResolvedValue(undefined),
    permanentlyDeleteEntry: vi.fn().mockResolvedValue(undefined),
  }),
}));

const loginA: LoginEntry = {
  id: 'entry-a',
  type: 'login',
  title: 'Bank A',
  username: 'alice',
  password: 'SecretPasswordA!',
  urls: ['https://bank-a.example', 'javascript:alert(1)'],
  notes: 'PIN 1234',
  passwordHistory: [],
  favorite: false,
  folderId: null,
  tags: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  revision: 1,
  deletedAt: null,
};

const loginB: LoginEntry = {
  ...loginA,
  id: 'entry-b',
  title: 'Bank B',
  password: 'SecretPasswordB!',
  notes: 'PIN 5678',
};

const noteEntry: NoteEntry = {
  id: 'note-1',
  type: 'note',
  title: 'Recovery Codes',
  content: 'ABCD-1234-EFGH-5678',
  favorite: false,
  folderId: null,
  tags: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  revision: 1,
  deletedAt: null,
};

describe('EntryDetail security hardening', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('masks password and login notes by default and resets visibility when switching entries', () => {
    const { rerender } = render(
      <I18nProvider>
        <EntryDetail entry={loginA} onEdit={vi.fn()} />
      </I18nProvider>
    );

    expect(screen.queryByText('SecretPasswordA!')).not.toBeInTheDocument();
    expect(screen.queryByText('PIN 1234')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show notes' }));

    expect(screen.getByText('SecretPasswordA!')).toBeInTheDocument();
    expect(screen.getByText('PIN 1234')).toBeInTheDocument();

    rerender(
      <I18nProvider>
        <EntryDetail entry={loginB} onEdit={vi.fn()} />
      </I18nProvider>
    );

    expect(screen.queryByText('SecretPasswordB!')).not.toBeInTheDocument();
    expect(screen.queryByText('PIN 5678')).not.toBeInTheDocument();
  });

  it('auto-hides revealed secrets after timeout and immediately on window blur', () => {
    render(
      <I18nProvider>
        <EntryDetail entry={noteEntry} onEdit={vi.fn()} />
      </I18nProvider>
    );

    expect(screen.queryByText('ABCD-1234-EFGH-5678')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show note content' }));
    expect(screen.getByText('ABCD-1234-EFGH-5678')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(screen.queryByText('ABCD-1234-EFGH-5678')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show note content' }));
    expect(screen.getByText('ABCD-1234-EFGH-5678')).toBeInTheDocument();

    fireEvent.blur(window);
    expect(screen.queryByText('ABCD-1234-EFGH-5678')).not.toBeInTheDocument();
  });

  it('omits external anchor links for unsafe URL schemes while keeping safe https links', () => {
    render(
      <I18nProvider>
        <EntryDetail entry={loginA} onEdit={vi.fn()} />
      </I18nProvider>
    );

    expect(screen.getByRole('link', { name: 'Open https://bank-a.example' })).toHaveAttribute(
      'href',
      'https://bank-a.example/'
    );
    expect(
      screen.queryByRole('link', { name: 'Open javascript:alert(1)' })
    ).not.toBeInTheDocument();
  });
});
