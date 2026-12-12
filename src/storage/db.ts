import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { SyncMeta } from '../types/sync';
import {
  DEFAULT_APP_PREFERENCES,
  type AppPreferences,
  type VaultEnvelope,
} from '../types/vault';

const DEFAULT_DB_NAME = 'secrets-vault-db';
const DB_VERSION = 1;

interface SecretsDBSchema extends DBSchema {
  envelopes: {
    key: 'current' | 'base';
    value: VaultEnvelope;
  };
  sync_meta: {
    key: 'meta';
    value: SyncMeta;
  };
  app_prefs: {
    key: 'prefs';
    value: AppPreferences;
  };
}

export interface VaultStorage {
  getCurrentEnvelope(): Promise<VaultEnvelope | null>;
  saveCurrentEnvelope(envelope: VaultEnvelope): Promise<void>;
  getBaseEnvelope(): Promise<VaultEnvelope | null>;
  saveBaseEnvelope(envelope: VaultEnvelope | null): Promise<void>;
  getSyncMeta(): Promise<SyncMeta>;
  saveSyncMeta(meta: SyncMeta): Promise<void>;
  getAppPrefs(): Promise<AppPreferences>;
  saveAppPrefs(prefs: AppPreferences): Promise<void>;
  hasLocalVault(): Promise<boolean>;
  clearVaultData(options?: { keepPreferences?: boolean }): Promise<void>;
  close(): Promise<void>;
}

const DEFAULT_SYNC_META_FIELDS: Omit<SyncMeta, 'deviceId'> = {
  driveConnected: false,
  driveEmail: null,
  fileId: null,
  lastSyncedRevision: null,
  lastSyncedAt: null,
  lastDailyBackupDate: null,
  pendingChanges: false,
  queuedAt: null,
  lastError: null,
};

export function createInitialSyncMeta(): SyncMeta {
  return {
    deviceId: globalThis.crypto.randomUUID(),
    ...DEFAULT_SYNC_META_FIELDS,
  };
}

export function createVaultStorage(dbName: string = DEFAULT_DB_NAME): VaultStorage {
  let dbPromise: Promise<IDBPDatabase<SecretsDBSchema>> | null = null;

  function getDb(): Promise<IDBPDatabase<SecretsDBSchema>> {
    if (!dbPromise) {
      dbPromise = openDB<SecretsDBSchema>(dbName, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('envelopes')) {
            db.createObjectStore('envelopes');
          }
          if (!db.objectStoreNames.contains('sync_meta')) {
            db.createObjectStore('sync_meta');
          }
          if (!db.objectStoreNames.contains('app_prefs')) {
            db.createObjectStore('app_prefs');
          }
        },
      });
    }
    return dbPromise;
  }

  return {
    async getCurrentEnvelope() {
      const db = await getDb();
      return (await db.get('envelopes', 'current')) ?? null;
    },

    async saveCurrentEnvelope(envelope: VaultEnvelope) {
      const db = await getDb();
      await db.put('envelopes', envelope, 'current');
    },

    async getBaseEnvelope() {
      const db = await getDb();
      return (await db.get('envelopes', 'base')) ?? null;
    },

    async saveBaseEnvelope(envelope: VaultEnvelope | null) {
      const db = await getDb();
      if (envelope === null) {
        await db.delete('envelopes', 'base');
      } else {
        await db.put('envelopes', envelope, 'base');
      }
    },

    async getSyncMeta() {
      const db = await getDb();
      const existing = await db.get('sync_meta', 'meta');
      if (existing) {
        return { ...DEFAULT_SYNC_META_FIELDS, ...existing };
      }
      const initial = createInitialSyncMeta();
      await db.put('sync_meta', initial, 'meta');
      return initial;
    },

    async saveSyncMeta(meta: SyncMeta) {
      const db = await getDb();
      await db.put('sync_meta', meta, 'meta');
    },

    async getAppPrefs() {
      const db = await getDb();
      const existing = await db.get('app_prefs', 'prefs');
      return existing ? { ...DEFAULT_APP_PREFERENCES, ...existing } : { ...DEFAULT_APP_PREFERENCES };
    },

    async saveAppPrefs(prefs: AppPreferences) {
      const db = await getDb();
      await db.put('app_prefs', prefs, 'prefs');
    },

    async hasLocalVault() {
      const db = await getDb();
      const current = await db.get('envelopes', 'current');
      return Boolean(current);
    },

    async clearVaultData(options?: { keepPreferences?: boolean }) {
      const db = await getDb();
      const stores: Array<'envelopes' | 'sync_meta' | 'app_prefs'> = ['envelopes', 'sync_meta'];
      if (!options?.keepPreferences) {
        stores.push('app_prefs');
      }
      const tx = db.transaction(stores, 'readwrite');
      await tx.objectStore('envelopes').clear();
      await tx.objectStore('sync_meta').clear();
      if (!options?.keepPreferences) {
        await tx.objectStore('app_prefs').clear();
      }
      await tx.done;
    },

    async close() {
      if (dbPromise) {
        const db = await dbPromise;
        db.close();
        dbPromise = null;
      }
    },
  };
}

export const defaultVaultStorage = createVaultStorage();
