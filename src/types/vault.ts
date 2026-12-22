export interface KdfParams {
  algorithm: 'argon2id';
  salt: string;
  memoryKiB: number;
  iterations: number;
  parallelism: number;
  hashLength: number;
}

export interface KeyWrapBlock {
  algorithm: 'AES-256-GCM';
  iv: string;
  wrappedDek: string;
}

export interface EncryptedPayload {
  algorithm: 'AES-256-GCM';
  iv: string;
  ciphertext: string;
}

export interface VaultEnvelopeHeader {
  format: 'secrets-vault';
  schemaVersion: 1;
  vaultId: string;
  kdf: KdfParams;
}

export interface VaultEnvelope extends VaultEnvelopeHeader {
  keyWrap: KeyWrapBlock;
  payload: EncryptedPayload;
}

export interface PasswordHistoryItem {
  password: string;
  changedAt: string;
}

export type ConflictReason = 'concurrent-edit' | 'edit-vs-delete';

export interface BaseVaultEntry {
  id: string;
  type: 'login' | 'note';
  title: string;
  favorite: boolean;
  folderId: string | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  revision: number;
  deletedAt: string | null;
  conflictOf?: string | null;
  conflictReason?: ConflictReason | null;
  conflictDetectedAt?: string | null;
}

export interface LoginEntry extends BaseVaultEntry {
  type: 'login';
  username: string;
  password: string;
  urls: string[];
  notes: string;
  passwordHistory: PasswordHistoryItem[];
}

export interface NoteEntry extends BaseVaultEntry {
  type: 'note';
  content: string;
}

export type VaultEntry = LoginEntry | NoteEntry;

export interface VaultFolder {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface GeneratorDefaults {
  mode: 'random' | 'passphrase';
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
  wordCount: number;
  separator: string;
  capitalize: boolean;
  includeNumber: boolean;
}

export interface VaultData {
  entries: VaultEntry[];
  folders: VaultFolder[];
  settings: {
    generator: GeneratorDefaults;
  };
  updatedAt: string;
}

export type ThemePreference = 'system' | 'light' | 'dark';
export type LanguagePreference = 'system' | 'en' | 'es' | 'it';
export type ResolvedLanguage = 'en' | 'es' | 'it';

export interface AppPreferences {
  theme: ThemePreference;
  language: LanguagePreference;
  autoLockMinutes: number;
  clipboardClearSeconds: number;
  privacyScreenOnBlur: boolean;
  lockOnBackgroundSeconds: number;
  autoHideSecretsSeconds: number;
  googleClientId: string;
  autoSyncOnUnlock: boolean;
  autoSyncMinIntervalMinutes: number;
}

export const DEFAULT_GENERATOR_SETTINGS: GeneratorDefaults = {
  mode: 'random',
  length: 20,
  uppercase: true,
  lowercase: true,
  numbers: true,
  symbols: true,
  excludeAmbiguous: false,
  wordCount: 5,
  separator: '-',
  capitalize: true,
  includeNumber: true,
};

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  theme: 'system',
  language: 'system',
  autoLockMinutes: 5,
  clipboardClearSeconds: 30,
  privacyScreenOnBlur: true,
  lockOnBackgroundSeconds: 60,
  autoHideSecretsSeconds: 30,
  googleClientId: '',
  autoSyncOnUnlock: true,
  autoSyncMinIntervalMinutes: 60,
};

export function createEmptyVaultData(nowIso: string = new Date().toISOString()): VaultData {
  return {
    entries: [],
    folders: [],
    settings: {
      generator: { ...DEFAULT_GENERATOR_SETTINGS },
    },
    updatedAt: nowIso,
  };
}
