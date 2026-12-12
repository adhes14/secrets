import { applyVaultImport, parseVaultEnvelopeJson } from '../backup/vaultExportImport';
import {
  decryptVaultDataWithSession,
  encryptVaultData,
  unlockVaultEnvelope,
  type UnlockedVaultSession,
} from '../crypto/vaultCrypto';
import type { VaultStorage } from '../storage/db';
import type { DriveFileMeta, MergeResult, SyncMeta, SyncOutcome, SyncProvider } from '../types/sync';
import type { AppPreferences, VaultData, VaultEnvelope } from '../types/vault';
import { DriveAuthError, OptimisticLockError } from './googleDriveClient';
import { areEntriesContentEqual, mergeVaults } from './mergeEngine';

export const MAX_DAILY_BACKUPS = 7;

export class RemoteKeyWrapChangedError extends Error {
  constructor(
    message = 'Your master password was changed on another device. Unlock with your updated master password to sync.'
  ) {
    super(message);
    this.name = 'RemoteKeyWrapChangedError';
  }
}

export interface SyncManagerOptions {
  isOnline?: () => boolean;
  now?: () => Date;
}

function areVaultsSemanticallyEqual(a: VaultData, b: VaultData): boolean {
  if (a.entries.length !== b.entries.length || a.folders.length !== b.folders.length) {
    return false;
  }
  const mapA = new Map(a.entries.map((e) => [e.id, e]));
  for (const eb of b.entries) {
    const ea = mapA.get(eb.id);
    if (!ea || !areEntriesContentEqual(ea, eb)) return false;
  }
  const folderMapA = new Map(a.folders.map((f) => [f.id, f]));
  for (const fb of b.folders) {
    const fa = folderMapA.get(fb.id);
    if (!fa || fa.name !== fb.name || Boolean(fa.deletedAt) !== Boolean(fb.deletedAt)) {
      return false;
    }
  }
  return true;
}

export function shouldAutoSyncOnUnlock(
  meta: SyncMeta,
  prefs: Pick<AppPreferences, 'autoSyncOnUnlock' | 'autoSyncMinIntervalMinutes'>,
  now: Date = new Date()
): boolean {
  if (!prefs.autoSyncOnUnlock || !meta.driveConnected) return false;
  if (meta.pendingChanges) return true;
  if (prefs.autoSyncMinIntervalMinutes <= 0) return true;
  if (!meta.lastSyncedAt) return true;
  const lastMs = Date.parse(meta.lastSyncedAt);
  if (Number.isNaN(lastMs)) return true;
  return now.getTime() - lastMs >= prefs.autoSyncMinIntervalMinutes * 60_000;
}

export class SyncManager {
  private readonly storage: VaultStorage;
  private readonly provider: SyncProvider;
  private readonly isOnlineFn: () => boolean;
  private readonly nowFn: () => Date;
  private syncInFlight: Promise<SyncOutcome> | null = null;

  constructor(storage: VaultStorage, provider: SyncProvider, options?: SyncManagerOptions) {
    this.storage = storage;
    this.provider = provider;
    this.isOnlineFn =
      options?.isOnline ??
      (() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
    this.nowFn = options?.now ?? (() => new Date());
  }

  async markLocalChange(): Promise<SyncMeta> {
    const meta = await this.storage.getSyncMeta();
    const nowIso = this.nowFn().toISOString();
    const updated: SyncMeta = {
      ...meta,
      pendingChanges: true,
      queuedAt: meta.queuedAt ?? nowIso,
      lastError: null,
    };
    await this.storage.saveSyncMeta(updated);
    return updated;
  }

  private async ensureDailyBackup(
    envelope: VaultEnvelope,
    meta: SyncMeta,
    todayDateStr: string
  ): Promise<SyncMeta> {
    if (meta.lastDailyBackupDate === todayDateStr) {
      return meta;
    }

    await this.provider.createDailyBackup(todayDateStr, JSON.stringify(envelope));
    const backups = await this.provider.listDailyBackups();
    if (backups.length > MAX_DAILY_BACKUPS) {
      const obsolete = backups.slice(MAX_DAILY_BACKUPS);
      for (const file of obsolete) {
        await this.provider.deleteFile(file.id);
      }
    }

    return {
      ...meta,
      lastDailyBackupDate: todayDateStr,
    };
  }

  async syncNow(session: UnlockedVaultSession, localData: VaultData): Promise<SyncOutcome> {
    if (this.syncInFlight) {
      return this.syncInFlight;
    }

    const promise = this.runSync(session, localData).finally(() => {
      this.syncInFlight = null;
    });
    this.syncInFlight = promise;
    return promise;
  }

  private async runSync(session: UnlockedVaultSession, localData: VaultData): Promise<SyncOutcome> {
    let meta = await this.storage.getSyncMeta();
    const now = this.nowFn();
    const nowIso = now.toISOString();
    const todayDateStr = nowIso.slice(0, 10);

    if (!this.isOnlineFn()) {
      return {
        status: 'queued_offline',
        syncMeta: meta,
      };
    }

    if (!this.provider.isAuthenticated()) {
      return {
        status: 'needs_reauth',
        syncMeta: meta,
        message: 'Google Drive authorization is required to sync.',
      };
    }

    try {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const remoteMeta = await this.provider.getVaultFileMeta();

        if (!remoteMeta) {
          const envelope = await encryptVaultData(session, localData);
          const created = await this.provider.createVaultFile(JSON.stringify(envelope));
          await this.storage.saveCurrentEnvelope(envelope);
          await this.storage.saveBaseEnvelope(envelope);

          let nextMeta: SyncMeta = {
            ...meta,
            driveConnected: true,
            fileId: created.id,
            lastSyncedRevision: created.revision,
            lastSyncedAt: nowIso,
            pendingChanges: false,
            queuedAt: null,
            lastError: null,
          };
          nextMeta = await this.ensureDailyBackup(envelope, nextMeta, todayDateStr);
          await this.storage.saveSyncMeta(nextMeta);

          return {
            status: 'synced',
            vaultData: localData,
            envelope,
            syncMeta: nextMeta,
          };
        }

        if (meta.lastSyncedRevision && remoteMeta.revision === meta.lastSyncedRevision) {
          if (!meta.pendingChanges) {
            const currentEnvelope =
              (await this.storage.getCurrentEnvelope()) ??
              (await encryptVaultData(session, localData));

            let nextMeta: SyncMeta = {
              ...meta,
              driveConnected: true,
              fileId: remoteMeta.id,
              lastSyncedAt: nowIso,
              lastError: null,
            };
            nextMeta = await this.ensureDailyBackup(currentEnvelope, nextMeta, todayDateStr);
            await this.storage.saveSyncMeta(nextMeta);

            return {
              status: 'synced',
              vaultData: localData,
              envelope: currentEnvelope,
              syncMeta: nextMeta,
            };
          }

          const envelope = await encryptVaultData(session, localData);
          try {
            const updatedRemote = await this.provider.updateVaultFile(
              remoteMeta.id,
              JSON.stringify(envelope),
              remoteMeta.revision
            );
            await this.storage.saveCurrentEnvelope(envelope);
            await this.storage.saveBaseEnvelope(envelope);

            let nextMeta: SyncMeta = {
              ...meta,
              driveConnected: true,
              fileId: updatedRemote.id,
              lastSyncedRevision: updatedRemote.revision,
              lastSyncedAt: nowIso,
              pendingChanges: false,
              queuedAt: null,
              lastError: null,
            };
            nextMeta = await this.ensureDailyBackup(envelope, nextMeta, todayDateStr);
            await this.storage.saveSyncMeta(nextMeta);

            return {
              status: 'synced',
              vaultData: localData,
              envelope,
              syncMeta: nextMeta,
            };
          } catch (err) {
            if (err instanceof OptimisticLockError) {
              meta = await this.storage.getSyncMeta();
              continue;
            }
            throw err;
          }
        }

        // Remote revision differs (or first sync on this device): download and 3-way merge
        const rawRemote = await this.provider.downloadFile(remoteMeta.id);
        const remoteEnvelope = parseVaultEnvelopeJson(rawRemote);

        if (remoteEnvelope.vaultId !== session.vaultId) {
          return {
            status: 'vault_mismatch',
            remoteEnvelope,
            remoteMeta,
            syncMeta: meta,
          };
        }

        if (remoteEnvelope.keyWrap.wrappedDek !== session.keyWrap.wrappedDek) {
          const errorMeta: SyncMeta = {
            ...meta,
            lastError: new RemoteKeyWrapChangedError().message,
          };
          await this.storage.saveSyncMeta(errorMeta);
          return {
            status: 'remote_key_changed',
            remoteEnvelope,
            remoteMeta,
            syncMeta: errorMeta,
          };
        }

        const remoteData = await decryptVaultDataWithSession(session, remoteEnvelope);
        const baseEnvelope = await this.storage.getBaseEnvelope();
        let baseData: VaultData | null = null;
        if (
          baseEnvelope &&
          baseEnvelope.vaultId === session.vaultId &&
          baseEnvelope.keyWrap.wrappedDek === session.keyWrap.wrappedDek
        ) {
          try {
            baseData = await decryptVaultDataWithSession(session, baseEnvelope);
          } catch {
            baseData = null;
          }
        }

        const mergeSummary: MergeResult = mergeVaults(baseData, localData, remoteData, nowIso);
        const remoteAlreadyMatches =
          !meta.pendingChanges && areVaultsSemanticallyEqual(mergeSummary.merged, remoteData);

        if (remoteAlreadyMatches) {
          await this.storage.saveCurrentEnvelope(remoteEnvelope);
          await this.storage.saveBaseEnvelope(remoteEnvelope);

          let nextMeta: SyncMeta = {
            ...meta,
            driveConnected: true,
            fileId: remoteMeta.id,
            lastSyncedRevision: remoteMeta.revision,
            lastSyncedAt: nowIso,
            pendingChanges: false,
            queuedAt: null,
            lastError: null,
          };
          nextMeta = await this.ensureDailyBackup(remoteEnvelope, nextMeta, todayDateStr);
          await this.storage.saveSyncMeta(nextMeta);

          return {
            status: 'synced',
            vaultData: remoteData,
            envelope: remoteEnvelope,
            syncMeta: nextMeta,
            mergeSummary,
          };
        }

        const mergedEnvelope = await encryptVaultData(session, mergeSummary.merged);
        try {
          const updatedRemote = await this.provider.updateVaultFile(
            remoteMeta.id,
            JSON.stringify(mergedEnvelope),
            remoteMeta.revision
          );
          await this.storage.saveCurrentEnvelope(mergedEnvelope);
          await this.storage.saveBaseEnvelope(mergedEnvelope);

          let nextMeta: SyncMeta = {
            ...meta,
            driveConnected: true,
            fileId: updatedRemote.id,
            lastSyncedRevision: updatedRemote.revision,
            lastSyncedAt: nowIso,
            pendingChanges: false,
            queuedAt: null,
            lastError: null,
          };
          nextMeta = await this.ensureDailyBackup(mergedEnvelope, nextMeta, todayDateStr);
          await this.storage.saveSyncMeta(nextMeta);

          return {
            status: 'synced',
            vaultData: mergeSummary.merged,
            envelope: mergedEnvelope,
            syncMeta: nextMeta,
            mergeSummary,
          };
        } catch (err) {
          if (err instanceof OptimisticLockError) {
            meta = await this.storage.getSyncMeta();
            continue;
          }
          throw err;
        }
      }

      throw new Error('Sync retried 3 times due to concurrent remote updates. Please try again.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unexpected sync failure.';
      const errorMeta: SyncMeta = {
        ...meta,
        lastError: message,
      };
      await this.storage.saveSyncMeta(errorMeta);

      if (err instanceof DriveAuthError) {
        return {
          status: 'needs_reauth',
          syncMeta: errorMeta,
          message,
        };
      }

      return {
        status: 'error',
        syncMeta: errorMeta,
        message,
      };
    }
  }

  async adoptRemoteVault(
    remoteEnvelope: VaultEnvelope,
    remoteMeta: DriveFileMeta,
    remotePassword: string
  ): Promise<{ data: VaultData; session: UnlockedVaultSession; syncMeta: SyncMeta }> {
    const { data, session } = await unlockVaultEnvelope(remoteEnvelope, remotePassword);
    const currentMeta = await this.storage.getSyncMeta();
    const nowIso = this.nowFn().toISOString();

    await this.storage.saveCurrentEnvelope(remoteEnvelope);
    await this.storage.saveBaseEnvelope(remoteEnvelope);

    const nextMeta: SyncMeta = {
      ...currentMeta,
      driveConnected: true,
      fileId: remoteMeta.id,
      lastSyncedRevision: remoteMeta.revision,
      lastSyncedAt: nowIso,
      pendingChanges: false,
      queuedAt: null,
      lastError: null,
    };
    await this.storage.saveSyncMeta(nextMeta);

    return { data, session, syncMeta: nextMeta };
  }

  async mergeMismatchedRemoteVault(
    localData: VaultData,
    remoteEnvelope: VaultEnvelope,
    remoteMeta: DriveFileMeta,
    remotePassword: string
  ): Promise<{
    data: VaultData;
    session: UnlockedVaultSession;
    envelope: VaultEnvelope;
    syncMeta: SyncMeta;
    mergeSummary: MergeResult;
  }> {
    const { data: remoteData, session: remoteSession } = await unlockVaultEnvelope(
      remoteEnvelope,
      remotePassword
    );
    const nowIso = this.nowFn().toISOString();
    const mergeSummary = mergeVaults(null, localData, remoteData, nowIso);
    const mergedEnvelope = await encryptVaultData(remoteSession, mergeSummary.merged);

    const updatedRemote = await this.provider.updateVaultFile(
      remoteMeta.id,
      JSON.stringify(mergedEnvelope),
      remoteMeta.revision
    );

    await this.storage.saveCurrentEnvelope(mergedEnvelope);
    await this.storage.saveBaseEnvelope(mergedEnvelope);

    const currentMeta = await this.storage.getSyncMeta();
    let nextMeta: SyncMeta = {
      ...currentMeta,
      driveConnected: true,
      fileId: updatedRemote.id,
      lastSyncedRevision: updatedRemote.revision,
      lastSyncedAt: nowIso,
      pendingChanges: false,
      queuedAt: null,
      lastError: null,
    };
    nextMeta = await this.ensureDailyBackup(mergedEnvelope, nextMeta, nowIso.slice(0, 10));
    await this.storage.saveSyncMeta(nextMeta);

    return {
      data: mergeSummary.merged,
      session: remoteSession,
      envelope: mergedEnvelope,
      syncMeta: nextMeta,
      mergeSummary,
    };
  }

  async resolveRemoteKeyChangeMerge(
    currentSession: UnlockedVaultSession,
    localData: VaultData,
    initialRemoteEnvelope: VaultEnvelope,
    initialRemoteMeta: DriveFileMeta,
    remotePassword: string
  ): Promise<{
    data: VaultData;
    session: UnlockedVaultSession;
    envelope: VaultEnvelope;
    syncMeta: SyncMeta;
    mergeSummary: MergeResult;
  }> {
    const baseEnvelope = await this.storage.getBaseEnvelope();
    let baseData: VaultData | null = null;
    if (
      baseEnvelope &&
      baseEnvelope.vaultId === currentSession.vaultId &&
      baseEnvelope.keyWrap.wrappedDek === currentSession.keyWrap.wrappedDek
    ) {
      try {
        baseData = await decryptVaultDataWithSession(currentSession, baseEnvelope);
      } catch {
        baseData = null;
      }
    }

    let remoteEnvelope = initialRemoteEnvelope;
    let remoteMeta = initialRemoteMeta;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const { data: remoteData, session: remoteSession } = await unlockVaultEnvelope(
        remoteEnvelope,
        remotePassword
      );
      const currentMeta = await this.storage.getSyncMeta();
      const nowIso = this.nowFn().toISOString();
      const todayDateStr = nowIso.slice(0, 10);

      const mergeSummary = mergeVaults(baseData, localData, remoteData, nowIso);
      const remoteAlreadyMatches =
        !currentMeta.pendingChanges && areVaultsSemanticallyEqual(mergeSummary.merged, remoteData);

      if (remoteAlreadyMatches) {
        await this.storage.saveCurrentEnvelope(remoteEnvelope);
        await this.storage.saveBaseEnvelope(remoteEnvelope);

        let nextMeta: SyncMeta = {
          ...currentMeta,
          driveConnected: true,
          fileId: remoteMeta.id,
          lastSyncedRevision: remoteMeta.revision,
          lastSyncedAt: nowIso,
          pendingChanges: false,
          queuedAt: null,
          lastError: null,
        };
        nextMeta = await this.ensureDailyBackup(remoteEnvelope, nextMeta, todayDateStr);
        await this.storage.saveSyncMeta(nextMeta);

        return {
          data: remoteData,
          session: remoteSession,
          envelope: remoteEnvelope,
          syncMeta: nextMeta,
          mergeSummary,
        };
      }

      const mergedEnvelope = await encryptVaultData(remoteSession, mergeSummary.merged);
      try {
        const updatedRemote = await this.provider.updateVaultFile(
          remoteMeta.id,
          JSON.stringify(mergedEnvelope),
          remoteMeta.revision
        );

        await this.storage.saveCurrentEnvelope(mergedEnvelope);
        await this.storage.saveBaseEnvelope(mergedEnvelope);

        let nextMeta: SyncMeta = {
          ...currentMeta,
          driveConnected: true,
          fileId: updatedRemote.id,
          lastSyncedRevision: updatedRemote.revision,
          lastSyncedAt: nowIso,
          pendingChanges: false,
          queuedAt: null,
          lastError: null,
        };
        nextMeta = await this.ensureDailyBackup(mergedEnvelope, nextMeta, todayDateStr);
        await this.storage.saveSyncMeta(nextMeta);

        return {
          data: mergeSummary.merged,
          session: remoteSession,
          envelope: mergedEnvelope,
          syncMeta: nextMeta,
          mergeSummary,
        };
      } catch (err) {
        if (err instanceof OptimisticLockError) {
          const freshMeta = await this.provider.getVaultFileMeta();
          if (!freshMeta) {
            throw err;
          }
          const rawFresh = await this.provider.downloadFile(freshMeta.id);
          remoteEnvelope = parseVaultEnvelopeJson(rawFresh);
          remoteMeta = freshMeta;
          continue;
        }
        throw err;
      }
    }

    throw new Error('Sync retried 3 times due to concurrent remote updates. Please try again.');
  }

  async listDailyBackups(): Promise<DriveFileMeta[]> {
    return this.provider.listDailyBackups();
  }

  async restoreDailyBackup(
    session: UnlockedVaultSession,
    currentData: VaultData,
    fileId: string,
    backupPassword: string,
    mode: 'merge' | 'replace'
  ): Promise<{ data: VaultData; envelope: VaultEnvelope; mergeSummary?: MergeResult }> {
    const raw = await this.provider.downloadFile(fileId);
    const envelope = parseVaultEnvelopeJson(raw);
    const { data: backupData } = await unlockVaultEnvelope(envelope, backupPassword);
    const nowIso = this.nowFn().toISOString();

    const applied = applyVaultImport(currentData, backupData, mode, nowIso);
    const updatedEnvelope = await encryptVaultData(session, applied.data);
    await this.storage.saveCurrentEnvelope(updatedEnvelope);
    await this.markLocalChange();

    return {
      data: applied.data,
      envelope: updatedEnvelope,
      mergeSummary: applied.mergeSummary,
    };
  }
}
