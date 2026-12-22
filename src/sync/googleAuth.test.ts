// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DRIVE_TOKEN_STORAGE_KEY,
  GoogleDriveAuth,
  type TokenStorageLike,
} from './googleAuth';

function createMemoryStorage(): TokenStorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

describe('GoogleDriveAuth', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    delete window.google;
  });

  it('persists access tokens across instances and invalidates on expiry or clientId change', () => {
    const storage = createMemoryStorage();
    const futureExpiry = Date.now() + 30 * 60_000;

    storage.setItem(
      DRIVE_TOKEN_STORAGE_KEY,
      JSON.stringify({
        accessToken: 'cached-token-123',
        expiresAtMs: futureExpiry,
        clientId: 'client-a.apps.googleusercontent.com',
      })
    );

    const auth = new GoogleDriveAuth(storage);
    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.getAccessToken()).toBe('cached-token-123');
    expect(auth.getExpiresAtMs()).toBe(futureExpiry);

    // Same clientId keeps token
    auth.syncClientId('client-a.apps.googleusercontent.com');
    expect(auth.isAuthenticated()).toBe(true);

    // Different clientId clears cached token and storage
    auth.syncClientId('client-b.apps.googleusercontent.com');
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.getAccessToken()).toBeNull();
    expect(storage.data.has(DRIVE_TOKEN_STORAGE_KEY)).toBe(false);
  });

  it('discards expired tokens loaded from storage', () => {
    const storage = createMemoryStorage();
    storage.setItem(
      DRIVE_TOKEN_STORAGE_KEY,
      JSON.stringify({
        accessToken: 'stale-token',
        expiresAtMs: Date.now() + 30_000, // within 60s safety margin -> expired
        clientId: 'client-a.apps.googleusercontent.com',
      })
    );

    const auth = new GoogleDriveAuth(storage);
    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.getAccessToken()).toBeNull();
    expect(storage.data.has(DRIVE_TOKEN_STORAGE_KEY)).toBe(false);
  });

  it('requests tokens with prompt and hint options, persists result, and clears on revoke', async () => {
    const storage = createMemoryStorage();
    const initCalls: Array<{ client_id: string; scope: string; hint?: string }> = [];
    const requestCalls: Array<{ prompt?: string; hint?: string } | undefined> = [];
    const revokeSpy = vi.fn((_token: string, done?: () => void) => done?.());

    window.google = {
      accounts: {
        oauth2: {
          initTokenClient(config) {
            initCalls.push({
              client_id: config.client_id,
              scope: config.scope,
              hint: config.hint,
            });
            return {
              requestAccessToken(overrideConfig) {
                requestCalls.push(overrideConfig);
                config.callback({
                  access_token: 'fresh-token-xyz',
                  expires_in: 3600,
                });
              },
            };
          },
          revoke: revokeSpy,
        },
      },
    };

    const auth = new GoogleDriveAuth(storage);
    const token = await auth.requestAccessToken('client-a.apps.googleusercontent.com', {
      prompt: '',
      hint: 'user@example.com',
    });

    expect(token).toBe('fresh-token-xyz');
    expect(initCalls[0]).toEqual({
      client_id: 'client-a.apps.googleusercontent.com',
      scope: 'https://www.googleapis.com/auth/drive.appdata',
      hint: 'user@example.com',
    });
    expect(requestCalls[0]).toEqual({
      prompt: '',
      hint: 'user@example.com',
    });
    expect(storage.data.get(DRIVE_TOKEN_STORAGE_KEY)).toContain('fresh-token-xyz');

    // Reopening the app restores the persisted token
    const reopenedAuth = new GoogleDriveAuth(storage);
    expect(reopenedAuth.isAuthenticated()).toBe(true);
    expect(reopenedAuth.getAccessToken()).toBe('fresh-token-xyz');

    // Revoking clears both memory and storage
    await reopenedAuth.revokeAccess();
    expect(revokeSpy).toHaveBeenCalledWith('fresh-token-xyz', expect.any(Function));
    expect(reopenedAuth.isAuthenticated()).toBe(false);
    expect(storage.data.has(DRIVE_TOKEN_STORAGE_KEY)).toBe(false);
  });

  it('defaults to sessionStorage and purges any legacy token from localStorage', () => {
    window.localStorage.clear();
    window.sessionStorage.clear();

    const futureExpiry = Date.now() + 30 * 60_000;
    window.localStorage.setItem(
      DRIVE_TOKEN_STORAGE_KEY,
      JSON.stringify({
        accessToken: 'legacy-token',
        expiresAtMs: futureExpiry,
        clientId: 'client-a.apps.googleusercontent.com',
      })
    );
    window.sessionStorage.setItem(
      DRIVE_TOKEN_STORAGE_KEY,
      JSON.stringify({
        accessToken: 'session-token',
        expiresAtMs: futureExpiry,
        clientId: 'client-a.apps.googleusercontent.com',
      })
    );

    const auth = new GoogleDriveAuth();
    expect(window.localStorage.getItem(DRIVE_TOKEN_STORAGE_KEY)).toBeNull();
    expect(auth.getAccessToken()).toBe('session-token');
  });
});
