import type { VaultData, VaultEnvelope } from './vault';

export type SyncStatus =
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'queued'
  | 'offline'
  | 'needs_reauth'
  | 'conflict'
  | 'error';

export interface SyncMeta {
  deviceId: string;
  driveConnected: boolean;
  driveEmail?: string | null;
  fileId: string | null;
  lastSyncedRevision: string | null;
  lastSyncedAt: string | null;
  lastDailyBackupDate: string | null;
  pendingChanges: boolean;
  queuedAt: string | null;
  lastError: string | null;
}

export interface DriveFileMeta {
  id: string;
  name: string;
  modifiedTime: string;
  revision: string;
  size?: number;
}

export interface SyncProvider {
  isAuthenticated(): boolean;
  getVaultFileMeta(): Promise<DriveFileMeta | null>;
  downloadFile(fileId: string): Promise<string>;
  createVaultFile(content: string): Promise<DriveFileMeta>;
  updateVaultFile(fileId: string, content: string, expectedRevision: string): Promise<DriveFileMeta>;
  listDailyBackups(): Promise<DriveFileMeta[]>;
  createDailyBackup(dateStr: string, content: string): Promise<DriveFileMeta>;
  deleteFile(fileId: string): Promise<void>;
}

export interface MergeResult {
  merged: VaultData;
  conflictsCreated: number;
  entriesAdded: number;
  entriesUpdated: number;
  entriesDeleted: number;
}

export type SyncOutcome =
  | {
      status: 'synced';
      vaultData: VaultData;
      envelope: VaultEnvelope;
      syncMeta: SyncMeta;
      mergeSummary?: MergeResult;
    }
  | {
      status: 'queued_offline';
      syncMeta: SyncMeta;
    }
  | {
      status: 'needs_reauth';
      syncMeta: SyncMeta;
      message: string;
    }
  | {
      status: 'vault_mismatch';
      remoteEnvelope: VaultEnvelope;
      remoteMeta: DriveFileMeta;
      syncMeta: SyncMeta;
    }
  | {
      status: 'remote_key_changed';
      remoteEnvelope: VaultEnvelope;
      remoteMeta: DriveFileMeta;
      syncMeta: SyncMeta;
    }
  | {
      status: 'error';
      syncMeta: SyncMeta;
      message: string;
    };
