import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { createVaultStorage, type VaultStorage } from './db';
import { DEFAULT_APP_PREFERENCES, type VaultEnvelope } from '../types/vault';

const SAMPLE_ENVELOPE: VaultEnvelope = {
  format: 'secrets-vault',
  schemaVersion: 1,
  vaultId: 'vault-test-1',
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
    wrappedDek: 'ZGVr',
  },
  payload: {
    algorithm: 'AES-256-GCM',
    iv: 'aXYy',
    ciphertext: 'Y2lwaGVy',
  },
};

describe('VaultStorage (IndexedDB)', () => {
  const openStorages: VaultStorage[] = [];

  function makeStorage(): VaultStorage {
    const dbName = `secrets-test-${globalThis.crypto.randomUUID()}`;
    const storage = createVaultStorage(dbName);
    openStorages.push(storage);
    return storage;
  }

  afterEach(async () => {
    while (openStorages.length > 0) {
      const storage = openStorages.pop();
      if (storage) {
        await storage.close();
      }
    }
  });

  it('stores and retrieves current and base envelopes', async () => {
    const storage = makeStorage();
    expect(await storage.hasLocalVault()).toBe(false);
    expect(await storage.getCurrentEnvelope()).toBeNull();
    expect(await storage.getBaseEnvelope()).toBeNull();

    await storage.saveCurrentEnvelope(SAMPLE_ENVELOPE);
    await storage.saveBaseEnvelope(SAMPLE_ENVELOPE);

    expect(await storage.hasLocalVault()).toBe(true);
    expect(await storage.getCurrentEnvelope()).toEqual(SAMPLE_ENVELOPE);
    expect(await storage.getBaseEnvelope()).toEqual(SAMPLE_ENVELOPE);

    await storage.saveBaseEnvelope(null);
    expect(await storage.getBaseEnvelope()).toBeNull();
  });

  it('persists offline queue sync metadata and app preferences', async () => {
    const storage = makeStorage();
    const initialMeta = await storage.getSyncMeta();
    expect(initialMeta.deviceId).toBeTruthy();
    expect(initialMeta.pendingChanges).toBe(false);

    const updatedMeta = {
      ...initialMeta,
      driveConnected: true,
      fileId: 'drive-file-123',
      pendingChanges: true,
      queuedAt: '2026-12-12T01:00:00.000Z',
    };
    await storage.saveSyncMeta(updatedMeta);
    expect(await storage.getSyncMeta()).toEqual(updatedMeta);

    expect(await storage.getAppPrefs()).toEqual(DEFAULT_APP_PREFERENCES);
    expect((await storage.getAppPrefs()).language).toBe('system');
    const updatedPrefs = {
      ...DEFAULT_APP_PREFERENCES,
      theme: 'dark' as const,
      language: 'es' as const,
      autoLockMinutes: 15,
      googleClientId: 'client-id-123.apps.googleusercontent.com',
    };
    await storage.saveAppPrefs(updatedPrefs);
    expect(await storage.getAppPrefs()).toEqual(updatedPrefs);
  });

  it('clears vault data cleanly while optionally preserving preferences', async () => {
    const storage = makeStorage();
    await storage.saveCurrentEnvelope(SAMPLE_ENVELOPE);
    await storage.saveAppPrefs({
      ...DEFAULT_APP_PREFERENCES,
      theme: 'light',
      language: 'it',
      autoLockMinutes: 10,
      clipboardClearSeconds: 45,
      googleClientId: 'saved-client-id',
    });

    await storage.clearVaultData({ keepPreferences: true });
    expect(await storage.hasLocalVault()).toBe(false);
    expect((await storage.getAppPrefs()).theme).toBe('light');
    expect((await storage.getAppPrefs()).language).toBe('it');

    await storage.clearVaultData({ keepPreferences: false });
    expect(await storage.getAppPrefs()).toEqual(DEFAULT_APP_PREFERENCES);
  });
});
