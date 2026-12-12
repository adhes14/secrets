// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VaultCryptoError } from '../crypto/vaultCrypto';
import { I18nProvider } from '../i18n/I18nContext';
import type { RemoteKeyChangePrompt } from '../state/VaultContext';
import { DEFAULT_APP_PREFERENCES, type ResolvedLanguage } from '../types/vault';
import { RemoteKeyChangeModal } from './RemoteKeyChangeModal';

const resolveMergeMock = vi.fn().mockResolvedValue(undefined);
const resolveAdoptMock = vi.fn().mockResolvedValue(undefined);
const dismissMock = vi.fn();

let activeLang: ResolvedLanguage = 'es';
let mockPendingChanges = false;
let mockPrompt: RemoteKeyChangePrompt | null = null;

vi.mock('../state/VaultContext', () => ({
  useVault: () => ({
    remoteKeyChange: mockPrompt,
    syncMeta: {
      deviceId: 'dev-1',
      driveConnected: true,
      fileId: 'drive-1',
      lastSyncedRevision: 'rev-1',
      lastSyncedAt: '2026-12-12T10:00:00.000Z',
      lastDailyBackupDate: null,
      pendingChanges: mockPendingChanges,
      queuedAt: mockPendingChanges ? '2026-12-12T10:05:00.000Z' : null,
      lastError: null,
    },
    resolveRemoteKeyChangeMerge: resolveMergeMock,
    resolveRemoteKeyChangeAdopt: resolveAdoptMock,
    dismissRemoteKeyChange: dismissMock,
    appPrefs: { ...DEFAULT_APP_PREFERENCES, language: activeLang },
    resolvedLanguage: activeLang,
    updatePreferences: vi.fn().mockResolvedValue(undefined),
  }),
}));

const DUMMY_PROMPT: RemoteKeyChangePrompt = {
  remoteEnvelope: {
    format: 'secrets-vault',
    schemaVersion: 1,
    vaultId: 'vault-123',
    kdf: {
      algorithm: 'argon2id',
      salt: 'c2FsdA==',
      memoryKiB: 1024,
      iterations: 1,
      parallelism: 1,
      hashLength: 32,
    },
    keyWrap: {
      algorithm: 'AES-256-GCM',
      iv: 'aXY=',
      wrappedDek: 'bmV3LWRlaw==',
    },
    payload: {
      algorithm: 'AES-256-GCM',
      iv: 'cGl2',
      ciphertext: 'Y3Q=',
    },
  },
  remoteMeta: {
    id: 'drive-1',
    name: 'vault.enc.json',
    modifiedTime: '2026-12-12T12:00:00.000Z',
    revision: 'rev-2',
  },
};

describe('RemoteKeyChangeModal', () => {
  beforeEach(() => {
    activeLang = 'es';
    mockPendingChanges = false;
    mockPrompt = DUMMY_PROMPT;
    resolveMergeMock.mockReset().mockResolvedValue(undefined);
    resolveAdoptMock.mockReset().mockResolvedValue(undefined);
    dismissMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders nothing when remoteKeyChange is null', () => {
    mockPrompt = null;
    const { container } = render(
      <I18nProvider>
        <RemoteKeyChangeModal />
      </I18nProvider>
    );
    expect(container.firstChild).toBeNull();
  });

  it('submits the updated master password to merge/sync and displays localized error on invalid password', async () => {
    resolveMergeMock.mockRejectedValueOnce(new VaultCryptoError('INVALID_PASSWORD', 'wrong'));

    render(
      <I18nProvider>
        <RemoteKeyChangeModal />
      </I18nProvider>
    );

    expect(screen.getByText('La contraseña maestra cambió en otro dispositivo')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Adoptar bóveda de Drive (Reemplazar local)' })).toBeNull();

    const input = screen.getByLabelText('Contraseña maestra actualizada');
    const submitBtn = screen.getByRole('button', { name: 'Desbloquear y sincronizar' });

    fireEvent.change(input, { target: { value: 'wrong-password' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Contraseña maestra incorrecta');
    });

    fireEvent.change(input, { target: { value: 'new-master-pass-123' } });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(resolveMergeMock).toHaveBeenCalledWith('new-master-pass-123');
    });
  });

  it('shows Adopt Drive Vault option when local pending changes exist and supports dismissal', async () => {
    mockPendingChanges = true;

    render(
      <I18nProvider>
        <RemoteKeyChangeModal />
      </I18nProvider>
    );

    const input = screen.getByLabelText('Contraseña maestra actualizada');
    const adoptBtn = screen.getByRole('button', {
      name: 'Adoptar bóveda de Drive (Reemplazar local)',
    });

    fireEvent.change(input, { target: { value: 'new-master-pass-123' } });
    fireEvent.click(adoptBtn);

    await waitFor(() => {
      expect(resolveAdoptMock).toHaveBeenCalledWith('new-master-pass-123');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(dismissMock).toHaveBeenCalledTimes(1);
  });
});
