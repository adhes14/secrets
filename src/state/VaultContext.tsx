import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyVaultImport,
  exportEncryptedVault,
  parseVaultEnvelopeJson,
  previewEncryptedImport,
  type VaultImportPreview,
} from '../backup/vaultExportImport';
import { getKdfProfileParams, type KdfSecurityProfile } from '../crypto/kdf';
import {
  changeMasterPassword,
  createVaultEnvelope,
  encryptVaultData,
  unlockVaultEnvelope,
  type UnlockedVaultSession,
} from '../crypto/vaultCrypto';
import {
  getSystemLanguages,
  readCachedLanguagePreference,
  resolveLanguage,
  translate,
  translateError,
  writeCachedLanguagePreference,
} from '../i18n';
import { createInitialSyncMeta, defaultVaultStorage } from '../storage/db';
import { googleDriveAuth, GoogleAuthError } from '../sync/googleAuth';
import { GoogleDriveClient } from '../sync/googleDriveClient';
import {
  resolveConflictKeepBoth,
  resolveConflictKeepMain,
  resolveConflictUseCopy,
} from '../sync/mergeEngine';
import { shouldAutoSyncOnUnlock, SyncManager } from '../sync/syncManager';
import type { DriveFileMeta, SyncMeta, SyncStatus } from '../types/sync';
import {
  createEmptyVaultData,
  DEFAULT_APP_PREFERENCES,
  type AppPreferences,
  type KdfParams,
  type LoginEntry,
  type NoteEntry,
  type ResolvedLanguage,
  type VaultData,
  type VaultEnvelope,
  type VaultEntry,
} from '../types/vault';

export type VaultLifecycle = 'loading' | 'onboarding' | 'locked' | 'unlocked';

export interface ToastMessage {
  id: string;
  kind: 'info' | 'success' | 'warning' | 'error';
  text: string;
}

export interface VaultMismatchPrompt {
  remoteEnvelope: VaultEnvelope;
  remoteMeta: DriveFileMeta;
}

export interface RemoteKeyChangePrompt {
  remoteEnvelope: VaultEnvelope;
  remoteMeta: DriveFileMeta;
}

export type NewLoginInput = {
  type: 'login';
  title: string;
  username: string;
  password: string;
  urls: string[];
  notes: string;
  folderId: string | null;
  tags: string[];
  favorite: boolean;
};

export type NewNoteInput = {
  type: 'note';
  title: string;
  content: string;
  folderId: string | null;
  tags: string[];
  favorite: boolean;
};

export type NewEntryInput = NewLoginInput | NewNoteInput;

export interface ChangePasswordOptions {
  kdfProfile?: KdfSecurityProfile;
  rotateDek?: boolean;
}

interface VaultContextValue {
  lifecycle: VaultLifecycle;
  vaultData: VaultData | null;
  currentKdf: KdfParams | null;
  syncMeta: SyncMeta;
  syncStatus: SyncStatus;
  appPrefs: AppPreferences;
  resolvedLanguage: ResolvedLanguage;
  effectiveClientId: string;
  isOnline: boolean;
  driveAuthenticated: boolean;
  vaultMismatch: VaultMismatchPrompt | null;
  remoteKeyChange: RemoteKeyChangePrompt | null;
  toasts: ToastMessage[];
  clipboardCountdown: number;
  clipboardLabel: string | null;

  notify: (text: string, kind?: ToastMessage['kind']) => void;
  dismissToast: (id: string) => void;
  copySecret: (value: string, label: string, sensitive?: boolean) => Promise<void>;
  clearClipboardNow: () => Promise<void>;

  createNewVault: (masterPassword: string, kdfProfile?: KdfSecurityProfile) => Promise<void>;
  unlockVault: (masterPassword: string) => Promise<void>;
  lockVault: () => void;
  restoreFromEncryptedBackup: (rawJson: string, password: string) => Promise<void>;
  restoreFromDriveOnOnboarding: (clientIdInput: string, masterPassword: string) => Promise<void>;
  resetLocalVault: () => Promise<void>;

  createEntry: (input: NewEntryInput) => Promise<VaultEntry>;
  updateEntry: (entry: VaultEntry) => Promise<void>;
  softDeleteEntry: (entryId: string) => Promise<void>;
  restoreEntry: (entryId: string) => Promise<void>;
  permanentlyDeleteEntry: (entryId: string) => Promise<void>;
  emptyTrash: () => Promise<void>;

  createFolder: (name: string) => Promise<void>;
  renameFolder: (folderId: string, name: string) => Promise<void>;
  deleteFolder: (folderId: string) => Promise<void>;

  resolveConflict: (conflictCopyId: string, resolution: 'keep-main' | 'use-copy' | 'keep-both') => Promise<void>;

  updatePreferences: (patch: Partial<AppPreferences>) => Promise<void>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
    options?: ChangePasswordOptions
  ) => Promise<void>;
  exportVault: (masterPassword: string) => Promise<{ json: string; filename: string }>;
  previewImport: (rawJson: string, importPassword: string) => Promise<VaultImportPreview>;
  commitImport: (importedData: VaultData, mode: 'merge' | 'replace') => Promise<void>;

  connectGoogleDrive: (interactive?: boolean) => Promise<boolean>;
  disconnectGoogleDrive: () => Promise<void>;
  syncNow: (options?: { allowInteractiveReauth?: boolean; allowConsentFallback?: boolean }) => Promise<void>;
  resolveVaultMismatchAdopt: (remotePassword: string) => Promise<void>;
  resolveVaultMismatchMerge: (remotePassword: string) => Promise<void>;
  dismissVaultMismatch: () => void;
  resolveRemoteKeyChangeAdopt: (remotePassword: string) => Promise<void>;
  resolveRemoteKeyChangeMerge: (remotePassword: string) => Promise<void>;
  dismissRemoteKeyChange: () => void;
  listDriveDailyBackups: () => Promise<DriveFileMeta[]>;
  restoreDriveDailyBackup: (
    fileId: string,
    backupPassword: string,
    mode: 'merge' | 'replace'
  ) => Promise<void>;
}

const VaultContext = createContext<VaultContextValue | null>(null);

const ENV_GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? '';

export const VaultProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [lifecycle, setLifecycle] = useState<VaultLifecycle>('loading');
  const [vaultData, setVaultData] = useState<VaultData | null>(null);
  const [currentKdf, setCurrentKdf] = useState<KdfParams | null>(null);
  const [syncMeta, setSyncMeta] = useState<SyncMeta>(createInitialSyncMeta);
  const [appPrefs, setAppPrefs] = useState<AppPreferences>(() => ({
    ...DEFAULT_APP_PREFERENCES,
    language: readCachedLanguagePreference(),
  }));
  const [systemLanguages, setSystemLanguages] = useState<readonly string[]>(getSystemLanguages);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator === 'undefined' ? true : navigator.onLine !== false
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [driveAuthenticated, setDriveAuthenticated] = useState(() => googleDriveAuth.isAuthenticated());
  const [vaultMismatch, setVaultMismatch] = useState<VaultMismatchPrompt | null>(null);
  const [remoteKeyChange, setRemoteKeyChange] = useState<RemoteKeyChangePrompt | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [clipboardCountdown, setClipboardCountdown] = useState(0);
  const [clipboardLabel, setClipboardLabel] = useState<string | null>(null);

  const sessionRef = useRef<UnlockedVaultSession | null>(null);
  const setActiveSession = useCallback((session: UnlockedVaultSession | null) => {
    sessionRef.current = session;
    setCurrentKdf(session ? session.kdf : null);
  }, []);
  const vaultDataRef = useRef<VaultData | null>(null);
  const appPrefsRef = useRef<AppPreferences>(appPrefs);
  const lastActivityRef = useRef<number>(Date.now());
  const hiddenAtRef = useRef<number | null>(null);
  const debounceSyncTimerRef = useRef<number | null>(null);
  const clipboardTimerRef = useRef<number | null>(null);
  const clipboardActiveRef = useRef<boolean>(false);
  const pendingClipboardClearRef = useRef<boolean>(false);

  const driveClient = useMemo(() => new GoogleDriveClient(googleDriveAuth), []);
  const syncManager = useMemo(() => new SyncManager(defaultVaultStorage, driveClient), [driveClient]);

  const resolvedLanguage = useMemo<ResolvedLanguage>(
    () => resolveLanguage(appPrefs.language, systemLanguages),
    [appPrefs.language, systemLanguages]
  );

  const resolvedLanguageRef = useRef<ResolvedLanguage>(resolvedLanguage);
  useEffect(() => {
    resolvedLanguageRef.current = resolvedLanguage;
  }, [resolvedLanguage]);

  useEffect(() => {
    vaultDataRef.current = vaultData;
  }, [vaultData]);

  useEffect(() => {
    appPrefsRef.current = appPrefs;
  }, [appPrefs]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (text: string, kind: ToastMessage['kind'] = 'info') => {
      const id = globalThis.crypto.randomUUID();
      setToasts((prev) => [...prev.slice(-3), { id, kind, text }]);
      window.setTimeout(() => dismissToast(id), 4500);
    },
    [dismissToast]
  );

  // Listen to OS/browser language changes when language preference is 'system'
  useEffect(() => {
    const onLanguageChange = () => {
      setSystemLanguages(getSystemLanguages());
    };
    window.addEventListener('languagechange', onLanguageChange);
    return () => window.removeEventListener('languagechange', onLanguageChange);
  }, []);

  // Keep cached language in sync
  useEffect(() => {
    writeCachedLanguagePreference(appPrefs.language);
  }, [appPrefs.language]);

  // Theme application
  useEffect(() => {
    const root = document.documentElement;
    if (appPrefs.theme === 'system') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      root.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = (e: MediaQueryListEvent) => {
        root.setAttribute('data-theme', e.matches ? 'dark' : 'light');
      };
      media.addEventListener('change', handler);
      return () => media.removeEventListener('change', handler);
    }
    root.setAttribute('data-theme', appPrefs.theme);
    return undefined;
  }, [appPrefs.theme]);

  // Initial load from IndexedDB
  useEffect(() => {
    let active = true;
    (async () => {
      const [hasVault, meta, prefs] = await Promise.all([
        defaultVaultStorage.hasLocalVault(),
        defaultVaultStorage.getSyncMeta(),
        defaultVaultStorage.getAppPrefs(),
      ]);
      if (!active) return;
      const clientId = (prefs.googleClientId || ENV_GOOGLE_CLIENT_ID).trim();
      googleDriveAuth.syncClientId(clientId);
      setDriveAuthenticated(googleDriveAuth.isAuthenticated());
      setSyncMeta(meta);
      appPrefsRef.current = prefs;
      setAppPrefs(prefs);
      setLifecycle(hasVault ? 'locked' : 'onboarding');
    })();
    return () => {
      active = false;
    };
  }, []);

  // Online / offline status listeners
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const tryWriteEmptyClipboard = useCallback(async (): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText('');
        pendingClipboardClearRef.current = false;
        return true;
      }
      pendingClipboardClearRef.current = false;
      return false;
    } catch {
      // Clipboard write may fail if tab lacks focus; retry on next focus/interaction.
      pendingClipboardClearRef.current = true;
      return false;
    }
  }, []);

  const clearClipboardNow = useCallback(async () => {
    if (clipboardTimerRef.current !== null) {
      window.clearInterval(clipboardTimerRef.current);
      clipboardTimerRef.current = null;
    }
    clipboardActiveRef.current = false;
    setClipboardCountdown(0);
    setClipboardLabel(null);
    await tryWriteEmptyClipboard();
  }, [tryWriteEmptyClipboard]);

  // Retry pending clipboard clear when the document regains focus or interaction
  useEffect(() => {
    const retryIfPending = () => {
      if (pendingClipboardClearRef.current && document.visibilityState === 'visible') {
        void tryWriteEmptyClipboard();
      }
    };
    window.addEventListener('focus', retryIfPending);
    window.addEventListener('pointerdown', retryIfPending, { passive: true });
    document.addEventListener('visibilitychange', retryIfPending);
    return () => {
      window.removeEventListener('focus', retryIfPending);
      window.removeEventListener('pointerdown', retryIfPending);
      document.removeEventListener('visibilitychange', retryIfPending);
    };
  }, [tryWriteEmptyClipboard]);

  const copySecret = useCallback(
    async (value: string, label: string, sensitive = true) => {
      const lang = resolvedLanguageRef.current;
      try {
        await navigator.clipboard.writeText(value);
        pendingClipboardClearRef.current = false;
      } catch {
        notify(translate(lang, 'toast.clipboardWriteError'), 'error');
        return;
      }

      if (!sensitive) {
        notify(translate(lang, 'toast.copiedSimple', { label }), 'success');
        return;
      }

      if (clipboardTimerRef.current !== null) {
        window.clearInterval(clipboardTimerRef.current);
        clipboardTimerRef.current = null;
      }

      const seconds = Math.max(5, appPrefs.clipboardClearSeconds);
      clipboardActiveRef.current = true;
      setClipboardLabel(label);
      setClipboardCountdown(seconds);
      notify(translate(lang, 'toast.copiedWithTimer', { label, seconds }), 'success');

      clipboardTimerRef.current = window.setInterval(() => {
        setClipboardCountdown((prev) => {
          if (prev <= 1) {
            void clearClipboardNow();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    },
    [appPrefs.clipboardClearSeconds, clearClipboardNow, notify]
  );

  const lockVault = useCallback(() => {
    if (debounceSyncTimerRef.current !== null) {
      window.clearTimeout(debounceSyncTimerRef.current);
      debounceSyncTimerRef.current = null;
    }
    if (clipboardActiveRef.current || clipboardTimerRef.current !== null) {
      void clearClipboardNow();
    }
    hiddenAtRef.current = null;
    setActiveSession(null);
    vaultDataRef.current = null;
    setVaultData(null);
    setVaultMismatch(null);
    setRemoteKeyChange(null);
    setLifecycle('locked');
  }, [clearClipboardNow, setActiveSession]);

  // Inactivity auto-lock + background lock check for mobile app switching
  useEffect(() => {
    if (lifecycle !== 'unlocked') return undefined;

    const autoLockMs = Math.max(1, appPrefs.autoLockMinutes) * 60_000;
    const backgroundLockSeconds = appPrefs.lockOnBackgroundSeconds;
    lastActivityRef.current = Date.now();
    hiddenAtRef.current = null;

    const bumpActivity = () => {
      lastActivityRef.current = Date.now();
    };

    const checkTimeout = () => {
      if (Date.now() - lastActivityRef.current >= autoLockMs) {
        lockVault();
        notify(translate(resolvedLanguageRef.current, 'toast.autoLocked'), 'info');
      }
    };

    const handleHidden = () => {
      if (hiddenAtRef.current === null) {
        hiddenAtRef.current = Date.now();
      }
      if (backgroundLockSeconds === 0) {
        lockVault();
        notify(translate(resolvedLanguageRef.current, 'toast.autoLockedBackground'), 'info');
      }
    };

    const handleVisible = () => {
      if (backgroundLockSeconds > 0 && hiddenAtRef.current !== null) {
        const elapsedMs = Date.now() - hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (elapsedMs >= backgroundLockSeconds * 1000) {
          lockVault();
          notify(translate(resolvedLanguageRef.current, 'toast.autoLockedBackground'), 'info');
          return;
        }
      } else {
        hiddenAtRef.current = null;
      }
      checkTimeout();
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        handleHidden();
      } else {
        handleVisible();
      }
    };

    const onPageHide = () => {
      handleHidden();
    };

    const onPageShow = () => {
      if (document.visibilityState === 'visible') {
        handleVisible();
      }
    };

    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;
    events.forEach((evt) => window.addEventListener(evt, bumpActivity, { passive: true }));
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    const interval = window.setInterval(checkTimeout, 10_000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, bumpActivity));
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      window.clearInterval(interval);
    };
  }, [
    appPrefs.autoLockMinutes,
    appPrefs.lockOnBackgroundSeconds,
    lifecycle,
    lockVault,
    notify,
  ]);

  const effectiveClientId = useMemo(
    () => (appPrefs.googleClientId || ENV_GOOGLE_CLIENT_ID).trim(),
    [appPrefs.googleClientId]
  );

  useEffect(() => {
    googleDriveAuth.syncClientId(effectiveClientId);
    setDriveAuthenticated(googleDriveAuth.isAuthenticated());
  }, [effectiveClientId]);

  useEffect(() => {
    const syncAuthState = () => {
      setDriveAuthenticated(googleDriveAuth.isAuthenticated());
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncAuthState();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    let timer: number | null = null;
    if (driveAuthenticated) {
      const expiresAtMs = googleDriveAuth.getExpiresAtMs();
      if (expiresAtMs > 0) {
        const delayMs = Math.max(1000, expiresAtMs - 60_000 - Date.now() + 500);
        timer = window.setTimeout(syncAuthState, delayMs);
      }
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      if (timer !== null) {
        window.clearTimeout(timer);
      }
    };
  }, [driveAuthenticated]);

  const requestDriveTokenWithHint = useCallback(
    async (
      clientId: string,
      forceConsent: boolean,
      hint?: string | null,
      allowConsentFallback = true
    ): Promise<string> => {
      const normalizedHint = hint?.trim() || undefined;
      if (forceConsent) {
        return googleDriveAuth.requestAccessToken(clientId, {
          prompt: 'consent',
          hint: normalizedHint,
        });
      }
      try {
        return await googleDriveAuth.requestAccessToken(clientId, {
          prompt: '',
          hint: normalizedHint,
        });
      } catch (err) {
        if (allowConsentFallback && err instanceof GoogleAuthError && err.code === 'TOKEN_FAILED') {
          return googleDriveAuth.requestAccessToken(clientId, {
            prompt: 'consent',
            hint: normalizedHint,
          });
        }
        throw err;
      }
    },
    []
  );

  const syncNow = useCallback(
    async (options?: { allowInteractiveReauth?: boolean; allowConsentFallback?: boolean }) => {
      const session = sessionRef.current;
      const currentData = vaultDataRef.current;
      if (!session || !currentData) return;

      const lang = resolvedLanguageRef.current;
      const allowConsentFallback = options?.allowConsentFallback ?? true;
      if (options?.allowInteractiveReauth && !googleDriveAuth.isAuthenticated()) {
        const latestMeta = await defaultVaultStorage.getSyncMeta();
        if (latestMeta.driveConnected && effectiveClientId && isOnline) {
          try {
            await requestDriveTokenWithHint(
              effectiveClientId,
              false,
              latestMeta.driveEmail,
              allowConsentFallback
            );
            setDriveAuthenticated(true);
            if (!latestMeta.driveEmail) {
              const email = await driveClient.getConnectedUserEmail();
              if (email) {
                const updatedMeta: SyncMeta = { ...latestMeta, driveEmail: email, lastError: null };
                await defaultVaultStorage.saveSyncMeta(updatedMeta);
                setSyncMeta(updatedMeta);
              }
            }
          } catch (err) {
            setDriveAuthenticated(googleDriveAuth.isAuthenticated());
            if (!allowConsentFallback) {
              notify(translate(lang, 'error.needsReauth'), 'warning');
            } else {
              notify(translateError(err, lang, 'toast.driveConnectFailed'), 'error');
            }
            return;
          }
        }
      }

      setIsSyncing(true);
      try {
        const outcome = await syncManager.syncNow(session, currentData);
        setDriveAuthenticated(googleDriveAuth.isAuthenticated());
        setSyncMeta(outcome.syncMeta);

        if (outcome.status === 'synced') {
          setVaultData(outcome.vaultData);
          vaultDataRef.current = outcome.vaultData;
          setRemoteKeyChange(null);
          if (outcome.mergeSummary && outcome.mergeSummary.conflictsCreated > 0) {
            notify(
              translate(lang, 'toast.syncedWithConflicts', {
                count: outcome.mergeSummary.conflictsCreated,
              }),
              'warning'
            );
          } else {
            notify(translate(lang, 'toast.syncedSuccess'), 'success');
          }
        } else if (outcome.status === 'queued_offline') {
          notify(translate(lang, 'toast.queuedOffline'), 'info');
        } else if (outcome.status === 'needs_reauth') {
          notify(
            translateError(new Error(outcome.message), lang, 'error.needsReauth'),
            'warning'
          );
        } else if (outcome.status === 'vault_mismatch') {
          setVaultMismatch({
            remoteEnvelope: outcome.remoteEnvelope,
            remoteMeta: outcome.remoteMeta,
          });
          notify(translate(lang, 'toast.vaultMismatch'), 'warning');
        } else if (outcome.status === 'remote_key_changed') {
          setRemoteKeyChange({
            remoteEnvelope: outcome.remoteEnvelope,
            remoteMeta: outcome.remoteMeta,
          });
          notify(translate(lang, 'error.remoteKeyWrapChanged'), 'warning');
        } else if (outcome.status === 'error') {
          notify(
            translateError(new Error(outcome.message), lang, 'sidebar.syncStatus.error'),
            'error'
          );
        }
      } finally {
        setIsSyncing(false);
      }
    },
    [driveClient, effectiveClientId, isOnline, notify, requestDriveTokenWithHint, syncManager]
  );

  const persistMutation = useCallback(
    async (nextData: VaultData) => {
      const session = sessionRef.current;
      if (!session) throw new Error('Vault is locked.');

      const stamped: VaultData = {
        ...nextData,
        updatedAt: new Date().toISOString(),
      };
      const envelope = await encryptVaultData(session, stamped);
      await defaultVaultStorage.saveCurrentEnvelope(envelope);
      const updatedMeta = await syncManager.markLocalChange();

      setVaultData(stamped);
      vaultDataRef.current = stamped;
      setSyncMeta(updatedMeta);

      if (
        appPrefsRef.current.autoSyncOnUnlock &&
        updatedMeta.driveConnected &&
        isOnline &&
        googleDriveAuth.isAuthenticated()
      ) {
        if (debounceSyncTimerRef.current !== null) {
          window.clearTimeout(debounceSyncTimerRef.current);
        }
        debounceSyncTimerRef.current = window.setTimeout(() => {
          if (appPrefsRef.current.autoSyncOnUnlock) {
            void syncNow();
          }
        }, 4000);
      }
    },
    [isOnline, syncManager, syncNow]
  );

  const createNewVault = useCallback(
    async (masterPassword: string, kdfProfile?: KdfSecurityProfile) => {
      const initialData = createEmptyVaultData();
      const kdfOverrides = kdfProfile ? getKdfProfileParams(kdfProfile) : undefined;
      const { envelope, session } = await createVaultEnvelope(
        masterPassword,
        initialData,
        kdfOverrides
      );
      await defaultVaultStorage.saveCurrentEnvelope(envelope);
      await defaultVaultStorage.saveBaseEnvelope(null);
      const meta = await defaultVaultStorage.getSyncMeta();

      setActiveSession(session);
      vaultDataRef.current = initialData;
      setVaultData(initialData);
      setSyncMeta(meta);
      setLifecycle('unlocked');
    },
    [setActiveSession]
  );

  const unlockVault = useCallback(
    async (masterPassword: string) => {
      const envelope = await defaultVaultStorage.getCurrentEnvelope();
      if (!envelope) {
        setLifecycle('onboarding');
        throw new Error('No local vault found.');
      }

      const { data, session } = await unlockVaultEnvelope(envelope, masterPassword);
      const meta = await defaultVaultStorage.getSyncMeta();
      setActiveSession(session);
      vaultDataRef.current = data;
      setVaultData(data);
      setSyncMeta(meta);
      setLifecycle('unlocked');

      const onlineNow = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      if (onlineNow && shouldAutoSyncOnUnlock(meta, appPrefsRef.current)) {
        void syncNow({
          allowInteractiveReauth: true,
          allowConsentFallback: false,
        });
      }
    },
    [setActiveSession, syncNow]
  );

  const restoreFromEncryptedBackup = useCallback(
    async (rawJson: string, password: string) => {
      const preview = await previewEncryptedImport(rawJson, password);
      const { envelope, session } = await createVaultEnvelope(password, preview.data);
      await defaultVaultStorage.saveCurrentEnvelope(envelope);
      await defaultVaultStorage.saveBaseEnvelope(null);
      const meta = await defaultVaultStorage.getSyncMeta();

      setActiveSession(session);
      vaultDataRef.current = preview.data;
      setVaultData(preview.data);
      setSyncMeta(meta);
      setLifecycle('unlocked');
    },
    [setActiveSession]
  );

  const restoreFromDriveOnOnboarding = useCallback(
    async (clientIdInput: string, masterPassword: string) => {
      const clientId = (clientIdInput || effectiveClientId).trim();
      await googleDriveAuth.requestAccessToken(clientId, true);
      setDriveAuthenticated(true);

      if (clientId && clientId !== appPrefs.googleClientId) {
        const nextPrefs = { ...appPrefs, googleClientId: clientId };
        await defaultVaultStorage.saveAppPrefs(nextPrefs);
        setAppPrefs(nextPrefs);
      }

      const remoteMeta = await driveClient.getVaultFileMeta();
      if (!remoteMeta) {
        throw new Error('No Secrets vault was found in your Google Drive appDataFolder.');
      }
      const [raw, driveEmail] = await Promise.all([
        driveClient.downloadFile(remoteMeta.id),
        driveClient.getConnectedUserEmail(),
      ]);
      const remoteEnvelope = parseVaultEnvelopeJson(raw);
      const adopted = await syncManager.adoptRemoteVault(remoteEnvelope, remoteMeta, masterPassword);
      const finalMeta = driveEmail ? { ...adopted.syncMeta, driveEmail } : adopted.syncMeta;
      if (driveEmail) {
        await defaultVaultStorage.saveSyncMeta(finalMeta);
      }

      setActiveSession(adopted.session);
      vaultDataRef.current = adopted.data;
      setVaultData(adopted.data);
      setSyncMeta(finalMeta);
      setLifecycle('unlocked');
    },
    [appPrefs, driveClient, effectiveClientId, setActiveSession, syncManager]
  );

  const resetLocalVault = useCallback(async () => {
    await clearClipboardNow();
    await googleDriveAuth.revokeAccess();
    setDriveAuthenticated(false);
    await defaultVaultStorage.clearVaultData({ keepPreferences: true });
    const freshMeta = await defaultVaultStorage.getSyncMeta();
    setActiveSession(null);
    vaultDataRef.current = null;
    setVaultData(null);
    setSyncMeta(freshMeta);
    setVaultMismatch(null);
    setRemoteKeyChange(null);
    setLifecycle('onboarding');
    notify(translate(resolvedLanguageRef.current, 'toast.vaultWiped'), 'info');
  }, [clearClipboardNow, notify, setActiveSession]);

  const createEntry = useCallback(
    async (input: NewEntryInput): Promise<VaultEntry> => {
      const current = vaultDataRef.current;
      if (!current) throw new Error('Vault is locked.');
      const now = new Date().toISOString();
      const id = globalThis.crypto.randomUUID();

      let entry: VaultEntry;
      if (input.type === 'login') {
        const login: LoginEntry = {
          id,
          type: 'login',
          title: input.title.trim(),
          username: input.username.trim(),
          password: input.password,
          urls: input.urls.map((u) => u.trim()).filter(Boolean),
          notes: input.notes,
          passwordHistory: [],
          favorite: input.favorite,
          folderId: input.folderId,
          tags: [...new Set(input.tags.map((t) => t.trim()).filter(Boolean))],
          createdAt: now,
          updatedAt: now,
          revision: 1,
          deletedAt: null,
        };
        entry = login;
      } else {
        const note: NoteEntry = {
          id,
          type: 'note',
          title: input.title.trim(),
          content: input.content,
          favorite: input.favorite,
          folderId: input.folderId,
          tags: [...new Set(input.tags.map((t) => t.trim()).filter(Boolean))],
          createdAt: now,
          updatedAt: now,
          revision: 1,
          deletedAt: null,
        };
        entry = note;
      }

      await persistMutation({
        ...current,
        entries: [entry, ...current.entries],
      });
      notify(translate(resolvedLanguageRef.current, 'toast.itemSaved'), 'success');
      return entry;
    },
    [notify, persistMutation]
  );

  const updateEntry = useCallback(
    async (updated: VaultEntry) => {
      const current = vaultDataRef.current;
      if (!current) throw new Error('Vault is locked.');
      const now = new Date().toISOString();

      const nextEntries = current.entries.map((existing): VaultEntry => {
        if (existing.id !== updated.id) return existing;

        if (existing.type === 'login' && updated.type === 'login') {
          const passwordChanged = existing.password !== updated.password && existing.password !== '';
          const nextHistory = passwordChanged
            ? [{ password: existing.password, changedAt: now }, ...existing.passwordHistory].slice(
                0,
                10
              )
            : updated.passwordHistory;

          return {
            ...updated,
            title: updated.title.trim(),
            username: updated.username.trim(),
            urls: updated.urls.map((u) => u.trim()).filter(Boolean),
            tags: [...new Set(updated.tags.map((t) => t.trim()).filter(Boolean))],
            passwordHistory: nextHistory,
            updatedAt: now,
            revision: existing.revision + 1,
          };
        }

        return {
          ...updated,
          title: updated.title.trim(),
          tags: [...new Set(updated.tags.map((t) => t.trim()).filter(Boolean))],
          updatedAt: now,
          revision: existing.revision + 1,
        };
      });

      await persistMutation({
        ...current,
        entries: nextEntries,
      });
      notify(translate(resolvedLanguageRef.current, 'toast.itemUpdated'), 'success');
    },
    [notify, persistMutation]
  );

  const softDeleteEntry = useCallback(
    async (entryId: string) => {
      const current = vaultDataRef.current;
      if (!current) return;
      const now = new Date().toISOString();
      await persistMutation({
        ...current,
        entries: current.entries.map((e) =>
          e.id === entryId ? { ...e, deletedAt: now, updatedAt: now, revision: e.revision + 1 } : e
        ),
      });
      notify(translate(resolvedLanguageRef.current, 'toast.movedToTrash'), 'info');
    },
    [notify, persistMutation]
  );

  const restoreEntry = useCallback(
    async (entryId: string) => {
      const current = vaultDataRef.current;
      if (!current) return;
      const now = new Date().toISOString();
      await persistMutation({
        ...current,
        entries: current.entries.map((e) =>
          e.id === entryId ? { ...e, deletedAt: null, updatedAt: now, revision: e.revision + 1 } : e
        ),
      });
      notify(translate(resolvedLanguageRef.current, 'toast.itemRestored'), 'success');
    },
    [notify, persistMutation]
  );

  const permanentlyDeleteEntry = useCallback(
    async (entryId: string) => {
      const current = vaultDataRef.current;
      if (!current) return;
      await persistMutation({
        ...current,
        entries: current.entries.filter((e) => e.id !== entryId),
      });
      notify(translate(resolvedLanguageRef.current, 'toast.itemDeletedForever'), 'info');
    },
    [notify, persistMutation]
  );

  const emptyTrash = useCallback(async () => {
    const current = vaultDataRef.current;
    if (!current) return;
    await persistMutation({
      ...current,
      entries: current.entries.filter((e) => !e.deletedAt),
    });
    notify(translate(resolvedLanguageRef.current, 'toast.trashEmptied'), 'info');
  }, [notify, persistMutation]);

  const createFolder = useCallback(
    async (name: string) => {
      const trimmed = name.trim();
      const current = vaultDataRef.current;
      if (!current || !trimmed) return;
      const now = new Date().toISOString();
      await persistMutation({
        ...current,
        folders: [
          ...current.folders,
          {
            id: globalThis.crypto.randomUUID(),
            name: trimmed,
            createdAt: now,
            updatedAt: now,
            deletedAt: null,
          },
        ],
      });
      notify(translate(resolvedLanguageRef.current, 'toast.folderCreated', { name: trimmed }), 'success');
    },
    [notify, persistMutation]
  );

  const renameFolder = useCallback(
    async (folderId: string, name: string) => {
      const trimmed = name.trim();
      const current = vaultDataRef.current;
      if (!current || !trimmed) return;
      const now = new Date().toISOString();
      await persistMutation({
        ...current,
        folders: current.folders.map((f) =>
          f.id === folderId ? { ...f, name: trimmed, updatedAt: now } : f
        ),
      });
    },
    [persistMutation]
  );

  const deleteFolder = useCallback(
    async (folderId: string) => {
      const current = vaultDataRef.current;
      if (!current) return;
      const now = new Date().toISOString();
      await persistMutation({
        ...current,
        folders: current.folders.map((f) =>
          f.id === folderId ? { ...f, deletedAt: now, updatedAt: now } : f
        ),
        entries: current.entries.map((e) =>
          e.folderId === folderId ? { ...e, folderId: null, updatedAt: now, revision: e.revision + 1 } : e
        ),
      });
      notify(translate(resolvedLanguageRef.current, 'toast.folderDeleted'), 'info');
    },
    [notify, persistMutation]
  );

  const resolveConflict = useCallback(
    async (conflictCopyId: string, resolution: 'keep-main' | 'use-copy' | 'keep-both') => {
      const current = vaultDataRef.current;
      if (!current) return;
      let next: VaultData;
      if (resolution === 'keep-main') {
        next = resolveConflictKeepMain(current, conflictCopyId);
      } else if (resolution === 'use-copy') {
        next = resolveConflictUseCopy(current, conflictCopyId);
      } else {
        next = resolveConflictKeepBoth(current, conflictCopyId);
      }
      await persistMutation(next);
      notify(translate(resolvedLanguageRef.current, 'toast.conflictResolved'), 'success');
    },
    [notify, persistMutation]
  );

  const updatePreferences = useCallback(async (patch: Partial<AppPreferences>) => {
    if (patch.autoSyncOnUnlock === false && debounceSyncTimerRef.current !== null) {
      window.clearTimeout(debounceSyncTimerRef.current);
      debounceSyncTimerRef.current = null;
    }
    setAppPrefs((prev) => {
      const next = { ...prev, ...patch };
      appPrefsRef.current = next;
      void defaultVaultStorage.saveAppPrefs(next);
      return next;
    });
  }, []);

  const changePassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string,
      options?: ChangePasswordOptions
    ) => {
      const currentEnvelope = await defaultVaultStorage.getCurrentEnvelope();
      if (!currentEnvelope) throw new Error('No local vault found.');

      const kdfOverrides = options?.kdfProfile
        ? getKdfProfileParams(options.kdfProfile)
        : {
            memoryKiB: currentEnvelope.kdf.memoryKiB,
            iterations: currentEnvelope.kdf.iterations,
            parallelism: currentEnvelope.kdf.parallelism,
            hashLength: currentEnvelope.kdf.hashLength,
          };

      const rotated = await changeMasterPassword(
        currentEnvelope,
        currentPassword,
        newPassword,
        kdfOverrides,
        { rotateDek: options?.rotateDek }
      );
      await defaultVaultStorage.saveCurrentEnvelope(rotated.envelope);
      if (options?.rotateDek) {
        await defaultVaultStorage.saveBaseEnvelope(null);
      }
      setActiveSession(rotated.session);
      vaultDataRef.current = rotated.data;
      setVaultData(rotated.data);
      const updatedMeta = await syncManager.markLocalChange();
      setSyncMeta(updatedMeta);
      notify(
        translate(
          resolvedLanguageRef.current,
          options?.rotateDek ? 'toast.masterPwAndKeyRotated' : 'toast.masterPwChanged'
        ),
        'success'
      );

      if (
        appPrefsRef.current.autoSyncOnUnlock &&
        updatedMeta.driveConnected &&
        isOnline &&
        googleDriveAuth.isAuthenticated()
      ) {
        if (debounceSyncTimerRef.current !== null) {
          window.clearTimeout(debounceSyncTimerRef.current);
        }
        debounceSyncTimerRef.current = window.setTimeout(() => {
          if (appPrefsRef.current.autoSyncOnUnlock) {
            void syncNow();
          }
        }, 4000);
      }
    },
    [isOnline, notify, setActiveSession, syncManager, syncNow]
  );

  const exportVault = useCallback(async (masterPassword: string) => {
    const currentEnvelope = await defaultVaultStorage.getCurrentEnvelope();
    if (!currentEnvelope) throw new Error('No local vault found.');
    return exportEncryptedVault(currentEnvelope, masterPassword);
  }, []);

  const previewImport = useCallback(async (rawJson: string, importPassword: string) => {
    return previewEncryptedImport(rawJson, importPassword);
  }, []);

  const commitImport = useCallback(
    async (importedData: VaultData, mode: 'merge' | 'replace') => {
      const current = vaultDataRef.current;
      if (!current) throw new Error('Vault is locked.');
      const applied = applyVaultImport(current, importedData, mode);
      await persistMutation(applied.data);
      const lang = resolvedLanguageRef.current;
      if (applied.mergeSummary && applied.mergeSummary.conflictsCreated > 0) {
        notify(
          translate(lang, 'toast.importedWithConflicts', {
            count: applied.mergeSummary.conflictsCreated,
          }),
          'warning'
        );
      } else {
        notify(translate(lang, 'toast.importedSuccess'), 'success');
      }
    },
    [notify, persistMutation]
  );

  const connectGoogleDrive = useCallback(
    async (interactive = true): Promise<boolean> => {
      const lang = resolvedLanguageRef.current;
      if (!effectiveClientId) {
        notify(translate(lang, 'toast.missingClientId'), 'warning');
        return false;
      }
      try {
        const currentMeta = await defaultVaultStorage.getSyncMeta();
        const forceConsent = interactive && !currentMeta.driveConnected;
        await requestDriveTokenWithHint(effectiveClientId, forceConsent, currentMeta.driveEmail);
        setDriveAuthenticated(true);
        const connectedEmail =
          currentMeta.driveEmail || (await driveClient.getConnectedUserEmail());
        const nextMeta: SyncMeta = {
          ...currentMeta,
          driveConnected: true,
          driveEmail: connectedEmail ?? currentMeta.driveEmail ?? null,
          lastError: null,
        };
        await defaultVaultStorage.saveSyncMeta(nextMeta);
        setSyncMeta(nextMeta);
        await syncNow();
        return true;
      } catch (err) {
        setDriveAuthenticated(googleDriveAuth.isAuthenticated());
        notify(translateError(err, lang, 'toast.driveConnectFailed'), 'error');
        return false;
      }
    },
    [driveClient, effectiveClientId, notify, requestDriveTokenWithHint, syncNow]
  );

  const disconnectGoogleDrive = useCallback(async () => {
    await googleDriveAuth.revokeAccess();
    setDriveAuthenticated(false);
    const currentMeta = await defaultVaultStorage.getSyncMeta();
    const nextMeta: SyncMeta = {
      ...currentMeta,
      driveConnected: false,
      driveEmail: null,
      fileId: null,
      lastSyncedRevision: null,
      lastError: null,
    };
    await defaultVaultStorage.saveSyncMeta(nextMeta);
    setSyncMeta(nextMeta);
    setVaultMismatch(null);
    setRemoteKeyChange(null);
    notify(translate(resolvedLanguageRef.current, 'toast.driveDisconnected'), 'info');
  }, [notify]);

  const resolveVaultMismatchAdopt = useCallback(
    async (remotePassword: string) => {
      if (!vaultMismatch) return;
      const adopted = await syncManager.adoptRemoteVault(
        vaultMismatch.remoteEnvelope,
        vaultMismatch.remoteMeta,
        remotePassword
      );
      setActiveSession(adopted.session);
      vaultDataRef.current = adopted.data;
      setVaultData(adopted.data);
      setSyncMeta(adopted.syncMeta);
      setVaultMismatch(null);
      notify(translate(resolvedLanguageRef.current, 'toast.driveAdopted'), 'success');
    },
    [notify, setActiveSession, syncManager, vaultMismatch]
  );

  const resolveVaultMismatchMerge = useCallback(
    async (remotePassword: string) => {
      const current = vaultDataRef.current;
      if (!vaultMismatch || !current) return;

      const merged = await syncManager.mergeMismatchedRemoteVault(
        current,
        vaultMismatch.remoteEnvelope,
        vaultMismatch.remoteMeta,
        remotePassword
      );
      setActiveSession(merged.session);
      vaultDataRef.current = merged.data;
      setVaultData(merged.data);
      setSyncMeta(merged.syncMeta);
      setVaultMismatch(null);
      notify(translate(resolvedLanguageRef.current, 'toast.driveMerged'), 'success');
    },
    [notify, setActiveSession, syncManager, vaultMismatch]
  );

  const dismissVaultMismatch = useCallback(() => setVaultMismatch(null), []);

  const resolveRemoteKeyChangeAdopt = useCallback(
    async (remotePassword: string) => {
      if (!remoteKeyChange) return;
      const adopted = await syncManager.adoptRemoteVault(
        remoteKeyChange.remoteEnvelope,
        remoteKeyChange.remoteMeta,
        remotePassword
      );
      setActiveSession(adopted.session);
      vaultDataRef.current = adopted.data;
      setVaultData(adopted.data);
      setSyncMeta(adopted.syncMeta);
      setRemoteKeyChange(null);
      notify(translate(resolvedLanguageRef.current, 'toast.remoteKeyUpdated'), 'success');
    },
    [notify, remoteKeyChange, setActiveSession, syncManager]
  );

  const resolveRemoteKeyChangeMerge = useCallback(
    async (remotePassword: string) => {
      const session = sessionRef.current;
      const current = vaultDataRef.current;
      if (!remoteKeyChange || !session || !current) return;

      const merged = await syncManager.resolveRemoteKeyChangeMerge(
        session,
        current,
        remoteKeyChange.remoteEnvelope,
        remoteKeyChange.remoteMeta,
        remotePassword
      );
      setActiveSession(merged.session);
      vaultDataRef.current = merged.data;
      setVaultData(merged.data);
      setSyncMeta(merged.syncMeta);
      setRemoteKeyChange(null);
      const lang = resolvedLanguageRef.current;
      if (merged.mergeSummary.conflictsCreated > 0) {
        notify(
          translate(lang, 'toast.syncedWithConflicts', {
            count: merged.mergeSummary.conflictsCreated,
          }),
          'warning'
        );
      } else {
        notify(translate(lang, 'toast.remoteKeyUpdated'), 'success');
      }
    },
    [notify, remoteKeyChange, setActiveSession, syncManager]
  );

  const dismissRemoteKeyChange = useCallback(() => setRemoteKeyChange(null), []);

  const listDriveDailyBackups = useCallback(async () => {
    return syncManager.listDailyBackups();
  }, [syncManager]);

  const restoreDriveDailyBackup = useCallback(
    async (fileId: string, backupPassword: string, mode: 'merge' | 'replace') => {
      const session = sessionRef.current;
      const current = vaultDataRef.current;
      if (!session || !current) throw new Error('Vault is locked.');
      const restored = await syncManager.restoreDailyBackup(
        session,
        current,
        fileId,
        backupPassword,
        mode
      );
      vaultDataRef.current = restored.data;
      setVaultData(restored.data);
      setSyncMeta(await defaultVaultStorage.getSyncMeta());
      notify(translate(resolvedLanguageRef.current, 'toast.dailyBackupRestored'), 'success');
    },
    [notify, syncManager]
  );

  const syncStatus = useMemo<SyncStatus>(() => {
    const activeConflicts =
      vaultData?.entries.filter((e) => !e.deletedAt && Boolean(e.conflictOf)).length ?? 0;
    if (isSyncing) return 'syncing';
    if (activeConflicts > 0) return 'conflict';
    if (!syncMeta.driveConnected) return 'idle';
    if (!isOnline) return syncMeta.pendingChanges ? 'queued' : 'offline';
    if (!driveAuthenticated) return 'needs_reauth';
    if (remoteKeyChange) return 'error';
    if (syncMeta.pendingChanges) return 'queued';
    if (syncMeta.lastError) return 'error';
    if (syncMeta.lastSyncedAt) return 'synced';
    return 'idle';
  }, [driveAuthenticated, isOnline, isSyncing, remoteKeyChange, syncMeta, vaultData]);

  const value: VaultContextValue = {
    lifecycle,
    vaultData,
    currentKdf,
    syncMeta,
    syncStatus,
    appPrefs,
    resolvedLanguage,
    effectiveClientId,
    isOnline,
    driveAuthenticated,
    vaultMismatch,
    remoteKeyChange,
    toasts,
    clipboardCountdown,
    clipboardLabel,
    notify,
    dismissToast,
    copySecret,
    clearClipboardNow,
    createNewVault,
    unlockVault,
    lockVault,
    restoreFromEncryptedBackup,
    restoreFromDriveOnOnboarding,
    resetLocalVault,
    createEntry,
    updateEntry,
    softDeleteEntry,
    restoreEntry,
    permanentlyDeleteEntry,
    emptyTrash,
    createFolder,
    renameFolder,
    deleteFolder,
    resolveConflict,
    updatePreferences,
    changePassword,
    exportVault,
    previewImport,
    commitImport,
    connectGoogleDrive,
    disconnectGoogleDrive,
    syncNow,
    resolveVaultMismatchAdopt,
    resolveVaultMismatchMerge,
    dismissVaultMismatch,
    resolveRemoteKeyChangeAdopt,
    resolveRemoteKeyChangeMerge,
    dismissRemoteKeyChange,
    listDriveDailyBackups,
    restoreDriveDailyBackup,
  };

  return <VaultContext.Provider value={value}>{children}</VaultContext.Provider>;
};

export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) {
    throw new Error('useVault must be used within a VaultProvider.');
  }
  return ctx;
}
