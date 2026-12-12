import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  changeMasterPassword,
  createVaultEnvelope,
  encryptVaultData,
  unlockVaultEnvelope,
} from '../crypto/vaultCrypto';
import { createVaultStorage, type VaultStorage } from '../storage/db';
import { testFixture } from '../test-utils/fixtures';
import type { DriveFileMeta, SyncProvider } from '../types/sync';
import { createEmptyVaultData, type LoginEntry, type VaultData } from '../types/vault';
import { OptimisticLockError } from './googleDriveClient';
import { shouldAutoSyncOnUnlock, SyncManager } from './syncManager';

const FAST_TEST_KDF = {
  memoryKiB: 1024,
  iterations: 1,
  parallelism: 1,
  hashLength: 32,
};

interface StoredFile {
  meta: DriveFileMeta;
  content: string;
}

class InMemoryDriveProvider implements SyncProvider {
  authenticated = true;
  vaultFile: StoredFile | null = null;
  backups = new Map<string, StoredFile>();
  revisionCounter = 0;
  simulateOptimisticLockOnce = false;
  concurrentInjectionContent: string | null = null;

  isAuthenticated(): boolean {
    return this.authenticated;
  }

  async getVaultFileMeta(): Promise<DriveFileMeta | null> {
    return this.vaultFile ? { ...this.vaultFile.meta } : null;
  }

  async downloadFile(fileId: string): Promise<string> {
    if (this.vaultFile?.meta.id === fileId) {
      return this.vaultFile.content;
    }
    for (const file of this.backups.values()) {
      if (file.meta.id === fileId) return file.content;
    }
    throw new Error(`File not found: ${fileId}`);
  }

  async createVaultFile(content: string): Promise<DriveFileMeta> {
    this.revisionCounter += 1;
    const meta: DriveFileMeta = {
      id: 'drive-vault-file',
      name: 'vault.enc.json',
      modifiedTime: new Date().toISOString(),
      revision: `rev-${this.revisionCounter}`,
    };
    this.vaultFile = { meta, content };
    return { ...meta };
  }

  async updateVaultFile(
    fileId: string,
    content: string,
    expectedRevision: string
  ): Promise<DriveFileMeta> {
    if (this.simulateOptimisticLockOnce) {
      this.simulateOptimisticLockOnce = false;
      this.revisionCounter += 1;
      if (this.vaultFile && this.concurrentInjectionContent) {
        this.vaultFile = {
          meta: {
            ...this.vaultFile.meta,
            revision: `rev-${this.revisionCounter}`,
          },
          content: this.concurrentInjectionContent,
        };
      }
      throw new OptimisticLockError();
    }

    if (!this.vaultFile || this.vaultFile.meta.id !== fileId) {
      throw new Error(`File not found: ${fileId}`);
    }
    if (this.vaultFile.meta.revision !== expectedRevision) {
      throw new OptimisticLockError();
    }
    this.revisionCounter += 1;
    const meta: DriveFileMeta = {
      ...this.vaultFile.meta,
      modifiedTime: new Date().toISOString(),
      revision: `rev-${this.revisionCounter}`,
    };
    this.vaultFile = { meta, content };
    return { ...meta };
  }

  async listDailyBackups(): Promise<DriveFileMeta[]> {
    return [...this.backups.values()]
      .map((f) => ({ ...f.meta }))
      .sort((a, b) => b.name.localeCompare(a.name));
  }

  async createDailyBackup(dateStr: string, content: string): Promise<DriveFileMeta> {
    const name = `backup-${dateStr}.enc.json`;
    const meta: DriveFileMeta = {
      id: `backup-id-${dateStr}`,
      name,
      modifiedTime: new Date().toISOString(),
      revision: `b-rev-${dateStr}`,
    };
    this.backups.set(name, { meta, content });
    return { ...meta };
  }

  async deleteFile(fileId: string): Promise<void> {
    for (const [key, value] of this.backups.entries()) {
      if (value.meta.id === fileId) {
        this.backups.delete(key);
        return;
      }
    }
  }
}

function makeEntry(id: string, title: string, password: string, updatedAt: string): LoginEntry {
  return {
    id,
    type: 'login',
    title,
    username: 'user@example.com',
    password,
    urls: ['https://example.com'],
    notes: '',
    passwordHistory: [],
    favorite: false,
    folderId: null,
    tags: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt,
    revision: 1,
    deletedAt: null,
  };
}

describe('SyncManager', () => {
  const openStorages: VaultStorage[] = [];

  function makeStorage(): VaultStorage {
    const storage = createVaultStorage(`secrets-sync-test-${globalThis.crypto.randomUUID()}`);
    openStorages.push(storage);
    return storage;
  }

  afterEach(async () => {
    while (openStorages.length > 0) {
      await openStorages.pop()?.close();
    }
  });

  it('queues offline changes and drains them when connectivity returns', async () => {
    const storage = makeStorage();
    const provider = new InMemoryDriveProvider();
    let online = false;
    let currentTime = new Date('2026-12-12T10:00:00.000Z');

    const syncManager = new SyncManager(storage, provider, {
      isOnline: () => online,
      now: () => currentTime,
    });

    const data = createEmptyVaultData(currentTime.toISOString());
    data.entries.push(makeEntry('e1', 'GitHub', testFixture('entry-initial'), currentTime.toISOString()));
    const { envelope, session } = await createVaultEnvelope(testFixture('vault-key'), data, FAST_TEST_KDF);
    await storage.saveCurrentEnvelope(envelope);

    const queuedMeta = await syncManager.markLocalChange();
    expect(queuedMeta.pendingChanges).toBe(true);

    const offlineOutcome = await syncManager.syncNow(session, data);
    expect(offlineOutcome.status).toBe('queued_offline');
    expect(provider.vaultFile).toBeNull();

    // Come back online
    online = true;
    const syncedOutcome = await syncManager.syncNow(session, data);
    expect(syncedOutcome.status).toBe('synced');
    if (syncedOutcome.status === 'synced') {
      expect(syncedOutcome.syncMeta.pendingChanges).toBe(false);
      expect(syncedOutcome.syncMeta.lastDailyBackupDate).toBe('2026-12-12');
    }
    expect(provider.vaultFile).not.toBeNull();
    expect((await provider.listDailyBackups()).length).toBe(1);
  });

  it('syncs two devices concurrently, retries optimistic lock conflicts, and preserves both edits as a conflict copy', async () => {
    const storageA = makeStorage();
    const storageB = makeStorage();
    const provider = new InMemoryDriveProvider();

    const syncA = new SyncManager(storageA, provider, {
      now: () => new Date('2026-12-12T12:00:00.000Z'),
    });
    const syncB = new SyncManager(storageB, provider, {
      now: () => new Date('2026-12-12T12:05:00.000Z'),
    });

    const baseData = createEmptyVaultData('2026-12-10T00:00:00.000Z');
    baseData.entries.push(
      makeEntry('e1', 'Email', testFixture('entry-base'), '2026-12-10T00:00:00.000Z')
    );

    const { envelope: initEnv, session: sessionA } = await createVaultEnvelope(
      testFixture('shared-key'),
      baseData,
      FAST_TEST_KDF
    );
    await storageA.saveCurrentEnvelope(initEnv);
    await syncA.markLocalChange();
    const initRes = await syncA.syncNow(sessionA, baseData);
    expect(initRes.status).toBe('synced');

    // Device B adopts same vault
    const remoteMeta = (await provider.getVaultFileMeta())!;
    const adoptedB = await syncB.adoptRemoteVault(initEnv, remoteMeta, testFixture('shared-key'));

    // Both devices go offline and edit e1 concurrently
    const dataA: VaultData = {
      ...baseData,
      entries: [
        {
          ...makeEntry('e1', 'Email', testFixture('device-a'), '2026-12-12T11:00:00.000Z'),
          revision: 2,
        },
      ],
      updatedAt: '2026-12-12T11:00:00.000Z',
    };
    await syncA.markLocalChange();
    const syncARes = await syncA.syncNow(sessionA, dataA);
    expect(syncARes.status).toBe('synced');

    // Device B edits e1 to a newer value AND simulates an optimistic lock collision on upload
    const dataB: VaultData = {
      ...adoptedB.data,
      entries: [
        {
          ...makeEntry('e1', 'Email', testFixture('device-b'), '2026-12-12T11:30:00.000Z'),
          revision: 2,
        },
      ],
      updatedAt: '2026-12-12T11:30:00.000Z',
    };
    await syncB.markLocalChange();

    // Even if another write races during B's update, OptimisticLockError triggers retry + merge
    const raceData: VaultData = {
      ...dataA,
      entries: [
        ...dataA.entries,
        makeEntry('e2', 'Extra On A', testFixture('extra-a'), '2026-12-12T11:45:00.000Z'),
      ],
    };
    provider.concurrentInjectionContent = JSON.stringify(
      await encryptVaultData(sessionA, raceData)
    );
    provider.simulateOptimisticLockOnce = true;

    const syncBRes = await syncB.syncNow(adoptedB.session, dataB);
    expect(syncBRes.status).toBe('synced');
    if (syncBRes.status === 'synced') {
      const e1Primary = syncBRes.vaultData.entries.find((e) => e.id === 'e1') as LoginEntry;
      const e1Conflict = syncBRes.vaultData.entries.find((e) => e.conflictOf === 'e1') as LoginEntry;
      const e2Added = syncBRes.vaultData.entries.find((e) => e.id === 'e2');

      expect(e1Primary.password).toBe(testFixture('device-b'));
      expect(e1Conflict).toBeDefined();
      expect(e1Conflict.password).toBe(testFixture('device-a'));
      expect(e2Added).toBeDefined();
    }
  });

  it('prunes daily rolling backups beyond 7 days and evaluates unlock auto-sync rules', async () => {
    const storage = makeStorage();
    const provider = new InMemoryDriveProvider();
    let day = 1;

    const syncManager = new SyncManager(storage, provider, {
      now: () => new Date(`2026-12-${String(day).padStart(2, '0')}T12:00:00.000Z`),
    });

    const data = createEmptyVaultData();
    const { envelope, session } = await createVaultEnvelope(
      testFixture('vault-key'),
      data,
      FAST_TEST_KDF
    );
    await storage.saveCurrentEnvelope(envelope);

    const initialMeta = await storage.getSyncMeta();
    // Not connected to Drive yet -> should not auto-sync on unlock
    expect(
      shouldAutoSyncOnUnlock(
        initialMeta,
        { autoSyncOnUnlock: true, autoSyncMinIntervalMinutes: 60 },
        new Date('2026-12-01T12:00:00.000Z')
      )
    ).toBe(false);

    for (day = 1; day <= 9; day += 1) {
      await syncManager.markLocalChange();
      const res = await syncManager.syncNow(session, data);
      expect(res.status).toBe('synced');
    }

    const backups = await provider.listDailyBackups();
    expect(backups).toHaveLength(7);
    expect(backups[0].name).toBe('backup-2026-12-09.enc.json');
    expect(backups[6].name).toBe('backup-2026-12-03.enc.json');

    const latestMeta = await storage.getSyncMeta();
    // Last synced at 2026-12-09T12:00:00.000Z
    expect(
      shouldAutoSyncOnUnlock(
        latestMeta,
        { autoSyncOnUnlock: true, autoSyncMinIntervalMinutes: 60 },
        new Date('2026-12-09T12:45:00.000Z')
      )
    ).toBe(false);
    expect(
      shouldAutoSyncOnUnlock(
        latestMeta,
        { autoSyncOnUnlock: true, autoSyncMinIntervalMinutes: 60 },
        new Date('2026-12-09T13:00:00.000Z')
      )
    ).toBe(true);

    // "Always" interval (0) syncs regardless of elapsed time
    expect(
      shouldAutoSyncOnUnlock(
        latestMeta,
        { autoSyncOnUnlock: true, autoSyncMinIntervalMinutes: 0 },
        new Date('2026-12-09T12:01:00.000Z')
      )
    ).toBe(true);

    // Pending local changes bypass the cooldown interval when auto-sync is enabled
    const pendingMeta = { ...latestMeta, pendingChanges: true };
    expect(
      shouldAutoSyncOnUnlock(
        pendingMeta,
        { autoSyncOnUnlock: true, autoSyncMinIntervalMinutes: 60 },
        new Date('2026-12-09T12:05:00.000Z')
      )
    ).toBe(true);

    // Manual-only mode (autoSyncOnUnlock: false) never auto-syncs on unlock, even with pending changes
    expect(
      shouldAutoSyncOnUnlock(
        pendingMeta,
        { autoSyncOnUnlock: false, autoSyncMinIntervalMinutes: 0 },
        new Date('2026-12-10T12:05:00.000Z')
      )
    ).toBe(false);
  });

  it('detects mismatched remote vaultId, adopts remote vault identity on merge, and prevents ping-pong across devices', async () => {
    const storagePc = makeStorage();
    const storagePhone = makeStorage();
    const provider = new InMemoryDriveProvider();
    const syncPc = new SyncManager(storagePc, provider, {
      now: () => new Date('2026-12-12T10:00:00.000Z'),
    });
    const syncPhone = new SyncManager(storagePhone, provider, {
      now: () => new Date('2026-12-12T10:05:00.000Z'),
    });

    // 1. PC creates its vault and syncs to Drive first
    const pcVault = createEmptyVaultData('2026-12-10T00:00:00.000Z');
    pcVault.entries.push(
      makeEntry('r1', 'Remote Bank', testFixture('remote-entry'), '2026-12-10T00:00:00.000Z')
    );
    const { envelope: pcEnv, session: pcSession } = await createVaultEnvelope(
      testFixture('remote-key'),
      pcVault,
      FAST_TEST_KDF
    );
    await storagePc.saveCurrentEnvelope(pcEnv);
    const pcInitOutcome = await syncPc.syncNow(pcSession, pcVault);
    expect(pcInitOutcome.status).toBe('synced');

    // 2. Phone creates a separate vault locally and connects to the same Drive
    let phoneVault = createEmptyVaultData('2026-12-11T00:00:00.000Z');
    phoneVault.entries.push(
      makeEntry('l1', 'Local Email', testFixture('local-entry'), '2026-12-11T00:00:00.000Z')
    );
    const { envelope: phoneEnv, session: phoneInitialSession } = await createVaultEnvelope(
      testFixture('local-key'),
      phoneVault,
      FAST_TEST_KDF
    );
    await storagePhone.saveCurrentEnvelope(phoneEnv);

    const outcome = await syncPhone.syncNow(phoneInitialSession, phoneVault);
    expect(outcome.status).toBe('vault_mismatch');

    let phoneUnifiedSession = phoneInitialSession;
    if (outcome.status === 'vault_mismatch') {
      const merged = await syncPhone.mergeMismatchedRemoteVault(
        phoneVault,
        outcome.remoteEnvelope,
        outcome.remoteMeta,
        testFixture('remote-key')
      );
      phoneVault = merged.data;
      phoneUnifiedSession = merged.session;

      expect(merged.data.entries.map((e) => e.id).sort()).toEqual(['l1', 'r1']);
      expect(merged.syncMeta.pendingChanges).toBe(false);
      // Merged vault keeps Drive/PC vaultId so PC does not see a mismatch later
      expect(merged.envelope.vaultId).toBe(pcSession.vaultId);
      expect(merged.session.vaultId).toBe(pcSession.vaultId);
    }

    // 3. PC reconnects / syncs later -> should merge cleanly with zero vault_mismatch
    const pcFollowUp = await syncPc.syncNow(pcSession, pcVault);
    expect(pcFollowUp.status).toBe('synced');
    if (pcFollowUp.status === 'synced') {
      expect(pcFollowUp.vaultData.entries.map((e) => e.id).sort()).toEqual(['l1', 'r1']);
    }

    // 4. Phone reconnects / syncs again -> also zero vault_mismatch
    const phoneFollowUp = await syncPhone.syncNow(phoneUnifiedSession, phoneVault);
    expect(phoneFollowUp.status).toBe('synced');
  });

  it('recovers when master password and DEK are rotated on another device, preserving 3-way merge changes and deletions', async () => {
    const storageA = makeStorage();
    const storageB = makeStorage();
    const provider = new InMemoryDriveProvider();

    const syncA = new SyncManager(storageA, provider, {
      now: () => new Date('2026-12-12T10:00:00.000Z'),
    });
    const syncB = new SyncManager(storageB, provider, {
      now: () => new Date('2026-12-12T10:15:00.000Z'),
    });

    const oldPw = testFixture('old-master-key');
    const newPw = testFixture('new-master-key');

    // 1. Device A creates vault with two entries (e1, e2) and syncs to Drive
    const baseData = createEmptyVaultData('2026-12-10T00:00:00.000Z');
    baseData.entries.push(
      makeEntry('e1', 'Shared Entry', testFixture('e1-base'), '2026-12-10T00:00:00.000Z'),
      makeEntry('e2', 'Deleted On A', testFixture('e2-base'), '2026-12-10T00:00:00.000Z')
    );
    const { envelope: initEnv, session: sessionAInitial } = await createVaultEnvelope(
      oldPw,
      baseData,
      FAST_TEST_KDF
    );
    await storageA.saveCurrentEnvelope(initEnv);
    const initSync = await syncA.syncNow(sessionAInitial, baseData);
    expect(initSync.status).toBe('synced');

    // 2. Device B adopts the vault with the old password
    const initRemoteMeta = (await provider.getVaultFileMeta())!;
    const adoptedB = await syncB.adoptRemoteVault(initEnv, initRemoteMeta, oldPw);

    // 3. Device A changes master password (with DEK rotation), soft-deletes e2, adds e3, and syncs
    const rotated = await changeMasterPassword(initEnv, oldPw, newPw, FAST_TEST_KDF, {
      rotateDek: true,
    });
    const dataAAfterRotation: VaultData = {
      ...rotated.data,
      entries: [
        ...rotated.data.entries.map((e) =>
          e.id === 'e2'
            ? { ...e, deletedAt: '2026-12-12T10:05:00.000Z', updatedAt: '2026-12-12T10:05:00.000Z', revision: 2 }
            : e
        ),
        makeEntry('e3', 'Added On A', testFixture('e3-a'), '2026-12-12T10:05:00.000Z'),
      ],
      updatedAt: '2026-12-12T10:05:00.000Z',
    };
    await storageA.saveCurrentEnvelope(rotated.envelope);
    await syncA.markLocalChange();
    const syncARotated = await syncA.syncNow(rotated.session, dataAAfterRotation);
    expect(syncARotated.status).toBe('synced');

    // 4. Device B makes an offline local addition (e4) while still unlocked with oldPw
    const dataBOffline: VaultData = {
      ...adoptedB.data,
      entries: [
        ...adoptedB.data.entries,
        makeEntry('e4', 'Added Offline On B', testFixture('e4-b'), '2026-12-12T10:10:00.000Z'),
      ],
      updatedAt: '2026-12-12T10:10:00.000Z',
    };
    await syncB.markLocalChange();

    // 5. Device B attempts to sync -> receives remote_key_changed outcome
    const bSyncOutcome = await syncB.syncNow(adoptedB.session, dataBOffline);
    expect(bSyncOutcome.status).toBe('remote_key_changed');
    if (bSyncOutcome.status !== 'remote_key_changed') return;
    expect(bSyncOutcome.syncMeta.lastError).toContain('master password was changed');

    // Wrong password must fail without mutating local envelope
    await expect(
      syncB.resolveRemoteKeyChangeMerge(
        adoptedB.session,
        dataBOffline,
        bSyncOutcome.remoteEnvelope,
        bSyncOutcome.remoteMeta,
        testFixture('wrong-password')
      )
    ).rejects.toThrow();

    // 6. Device B resolves with newPw -> 3-way merge preserves e1, e3, e4 and respects soft-deletion of e2 with 0 conflicts
    const resolved = await syncB.resolveRemoteKeyChangeMerge(
      adoptedB.session,
      dataBOffline,
      bSyncOutcome.remoteEnvelope,
      bSyncOutcome.remoteMeta,
      newPw
    );

    const activeIds = resolved.data.entries.filter((e) => !e.deletedAt).map((e) => e.id).sort();
    expect(activeIds).toEqual(['e1', 'e3', 'e4']);
    expect(resolved.data.entries.find((e) => e.id === 'e2')?.deletedAt).toBe('2026-12-12T10:05:00.000Z');
    expect(resolved.mergeSummary.conflictsCreated).toBe(0);
    expect(resolved.syncMeta.pendingChanges).toBe(false);
    expect(resolved.syncMeta.lastError).toBeNull();
    expect(resolved.envelope.keyWrap.wrappedDek).toBe(rotated.session.keyWrap.wrappedDek);

    // Local envelope on Device B can now be unlocked with newPw (and not oldPw)
    const savedOnB = (await storageB.getCurrentEnvelope())!;
    const unlockedOnB = await unlockVaultEnvelope(savedOnB, newPw);
    expect(unlockedOnB.data.entries.filter((e) => !e.deletedAt).map((e) => e.id).sort()).toEqual([
      'e1',
      'e3',
      'e4',
    ]);
    await expect(unlockVaultEnvelope(savedOnB, oldPw)).rejects.toThrow();

    // 7. Device A syncs again and seamlessly receives e4 with zero errors
    const syncAFollowUp = await syncA.syncNow(rotated.session, dataAAfterRotation);
    expect(syncAFollowUp.status).toBe('synced');
    if (syncAFollowUp.status === 'synced') {
      expect(syncAFollowUp.vaultData.entries.filter((e) => !e.deletedAt).map((e) => e.id).sort()).toEqual([
        'e1',
        'e3',
        'e4',
      ]);
    }
  });

  it('adopts remote envelope without redundant Drive upload when Device B has no pending local changes', async () => {
    const storageA = makeStorage();
    const storageB = makeStorage();
    const provider = new InMemoryDriveProvider();

    const syncA = new SyncManager(storageA, provider, {
      now: () => new Date('2026-12-12T10:00:00.000Z'),
    });
    const syncB = new SyncManager(storageB, provider, {
      now: () => new Date('2026-12-12T10:05:00.000Z'),
    });

    const oldPw = testFixture('old-clean-key');
    const newPw = testFixture('new-clean-key');

    const baseData = createEmptyVaultData('2026-12-10T00:00:00.000Z');
    baseData.entries.push(
      makeEntry('e1', 'Entry 1', testFixture('e1-clean'), '2026-12-10T00:00:00.000Z')
    );
    const { envelope: initEnv, session: sessionA } = await createVaultEnvelope(
      oldPw,
      baseData,
      FAST_TEST_KDF
    );
    await storageA.saveCurrentEnvelope(initEnv);
    await syncA.syncNow(sessionA, baseData);

    const initMeta = (await provider.getVaultFileMeta())!;
    const adoptedB = await syncB.adoptRemoteVault(initEnv, initMeta, oldPw);

    // Device A rotates password and syncs
    const rotated = await changeMasterPassword(initEnv, oldPw, newPw, FAST_TEST_KDF);
    await storageA.saveCurrentEnvelope(rotated.envelope);
    await syncA.markLocalChange();
    await syncA.syncNow(rotated.session, rotated.data);
    const revBeforeB = provider.revisionCounter;

    // Device B syncs with no local pending changes
    const bOutcome = await syncB.syncNow(adoptedB.session, adoptedB.data);
    expect(bOutcome.status).toBe('remote_key_changed');
    if (bOutcome.status !== 'remote_key_changed') return;

    const resolved = await syncB.resolveRemoteKeyChangeMerge(
      adoptedB.session,
      adoptedB.data,
      bOutcome.remoteEnvelope,
      bOutcome.remoteMeta,
      newPw
    );

    // No extra Drive upload was performed
    expect(provider.revisionCounter).toBe(revBeforeB);
    expect(resolved.syncMeta.lastError).toBeNull();
    expect(resolved.syncMeta.pendingChanges).toBe(false);
    expect(resolved.envelope.keyWrap.wrappedDek).toBe(rotated.session.keyWrap.wrappedDek);
  });
});
