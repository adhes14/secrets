export type GoogleAuthErrorCode =
  | 'NO_CLIENT_ID'
  | 'OFFLINE'
  | 'SCRIPT_LOAD_FAILED'
  | 'USER_CANCELLED'
  | 'TOKEN_FAILED';

export class GoogleAuthError extends Error {
  readonly code: GoogleAuthErrorCode;

  constructor(code: GoogleAuthErrorCode, message: string) {
    super(message);
    this.name = 'GoogleAuthError';
    this.code = code;
  }
}

export type GoogleAuthPrompt = '' | 'consent' | 'select_account';

export interface GoogleAuthRequestOptions {
  prompt?: GoogleAuthPrompt;
  hint?: string;
}

interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken(overrideConfig?: { prompt?: string; hint?: string }): void;
}

interface GoogleAccountsOAuth2 {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    hint?: string;
    callback: (response: GoogleTokenResponse) => void;
    error_callback?: (error: { type?: string; message?: string }) => void;
  }): GoogleTokenClient;
  revoke(token: string, done?: () => void): void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleAccountsOAuth2;
      };
    };
  }
}

const DRIVE_APP_DATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const EXPIRY_SAFETY_MARGIN_MS = 60_000;
export const DRIVE_TOKEN_STORAGE_KEY = 'secrets.googleDriveToken.v1';

interface StoredDriveToken {
  accessToken: string;
  expiresAtMs: number;
  clientId: string;
}

export type TokenStorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

let gsiScriptPromise: Promise<void> | null = null;

function purgeLegacyLocalStorageToken(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

function getDefaultTokenStorage(): TokenStorageLike | null {
  purgeLegacyLocalStorageToken();
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage;
    }
  } catch {
    // Ignore storage access errors (e.g. restricted contexts)
  }
  return null;
}

function loadGsiScript(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(
      new GoogleAuthError('SCRIPT_LOAD_FAILED', 'Google Identity Services requires a browser environment.')
    );
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return Promise.reject(
      new GoogleAuthError('OFFLINE', 'Cannot connect to Google Drive while offline.')
    );
  }
  if (gsiScriptPromise) {
    return gsiScriptPromise;
  }

  gsiScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GSI_SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gsiScriptPromise = null;
          reject(new GoogleAuthError('SCRIPT_LOAD_FAILED', 'Failed to load Google sign-in script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GSI_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gsiScriptPromise = null;
      reject(
        new GoogleAuthError(
          'SCRIPT_LOAD_FAILED',
          'Could not load Google Identity Services. Check network connectivity or content blockers.'
        )
      );
    };
    document.head.appendChild(script);
  });

  return gsiScriptPromise;
}

export class GoogleDriveAuth {
  private accessToken: string | null = null;
  private expiresAtMs: number = 0;
  private tokenClientId: string | null = null;
  private readonly storage: TokenStorageLike | null;

  constructor(storage: TokenStorageLike | null = getDefaultTokenStorage()) {
    this.storage = storage;
    this.loadFromStorage();
  }

  private loadFromStorage(): void {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(DRIVE_TOKEN_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<StoredDriveToken>;
      if (
        typeof parsed.accessToken === 'string' &&
        parsed.accessToken.length > 0 &&
        typeof parsed.expiresAtMs === 'number' &&
        typeof parsed.clientId === 'string' &&
        Date.now() < parsed.expiresAtMs - EXPIRY_SAFETY_MARGIN_MS
      ) {
        this.accessToken = parsed.accessToken;
        this.expiresAtMs = parsed.expiresAtMs;
        this.tokenClientId = parsed.clientId;
      } else {
        this.storage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
      }
    } catch {
      this.clearStorage();
    }
  }

  private persistToStorage(): void {
    if (!this.storage || !this.accessToken || !this.tokenClientId) return;
    try {
      const payload: StoredDriveToken = {
        accessToken: this.accessToken,
        expiresAtMs: this.expiresAtMs,
        clientId: this.tokenClientId,
      };
      this.storage.setItem(DRIVE_TOKEN_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota / private browsing storage errors
    }
  }

  private clearStorage(): void {
    if (!this.storage) return;
    try {
      this.storage.removeItem(DRIVE_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  syncClientId(clientId: string): void {
    const trimmed = clientId.trim();
    if (this.tokenClientId && this.tokenClientId !== trimmed) {
      this.clearToken();
    }
  }

  isAuthenticated(): boolean {
    return Boolean(this.accessToken && Date.now() < this.expiresAtMs - EXPIRY_SAFETY_MARGIN_MS);
  }

  getExpiresAtMs(): number {
    return this.isAuthenticated() ? this.expiresAtMs : 0;
  }

  getAccessToken(): string | null {
    return this.isAuthenticated() ? this.accessToken : null;
  }

  clearToken(): void {
    this.accessToken = null;
    this.expiresAtMs = 0;
    this.tokenClientId = null;
    this.clearStorage();
  }

  async requestAccessToken(
    clientId: string,
    interactiveOrOptions: boolean | GoogleAuthRequestOptions = true
  ): Promise<string> {
    const trimmedClientId = clientId.trim();
    if (!trimmedClientId) {
      throw new GoogleAuthError(
        'NO_CLIENT_ID',
        'A Google OAuth Client ID is required before connecting Google Drive.'
      );
    }

    this.syncClientId(trimmedClientId);

    const options: GoogleAuthRequestOptions =
      typeof interactiveOrOptions === 'boolean'
        ? { prompt: interactiveOrOptions ? 'consent' : '' }
        : interactiveOrOptions;
    const prompt: GoogleAuthPrompt = options.prompt ?? 'consent';
    const hint = options.hint?.trim() || undefined;

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new GoogleAuthError('OFFLINE', 'Cannot authorize Google Drive while offline.');
    }

    if (prompt === '' && this.isAuthenticated() && this.accessToken) {
      return this.accessToken;
    }

    await loadGsiScript();

    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
      throw new GoogleAuthError(
        'SCRIPT_LOAD_FAILED',
        'Google OAuth2 client did not initialize properly.'
      );
    }

    return new Promise<string>((resolve, reject) => {
      const tokenClient = oauth2.initTokenClient({
        client_id: trimmedClientId,
        scope: DRIVE_APP_DATA_SCOPE,
        ...(hint ? { hint } : {}),
        callback: (response) => {
          if (response.error || !response.access_token) {
            const msg = response.error_description || response.error || 'Token authorization failed.';
            if (response.error === 'access_denied' || response.error === 'popup_closed') {
              reject(new GoogleAuthError('USER_CANCELLED', 'Google authorization was canceled.'));
            } else {
              reject(new GoogleAuthError('TOKEN_FAILED', msg));
            }
            return;
          }

          const expiresInSec = response.expires_in ?? 3600;
          this.accessToken = response.access_token;
          this.expiresAtMs = Date.now() + expiresInSec * 1000;
          this.tokenClientId = trimmedClientId;
          this.persistToStorage();
          resolve(response.access_token);
        },
        error_callback: (err) => {
          if (err?.type === 'popup_closed') {
            reject(new GoogleAuthError('USER_CANCELLED', 'Google sign-in popup was closed.'));
          } else {
            reject(
              new GoogleAuthError(
                'TOKEN_FAILED',
                err?.message || 'Google authorization popup failed or was blocked.'
              )
            );
          }
        },
      });

      tokenClient.requestAccessToken({
        prompt,
        ...(hint ? { hint } : {}),
      });
    });
  }

  async revokeAccess(): Promise<void> {
    const token = this.accessToken;
    this.clearToken();
    if (!token || !window.google?.accounts?.oauth2) {
      return;
    }
    await new Promise<void>((resolve) => {
      window.google?.accounts?.oauth2?.revoke(token, () => resolve());
    });
  }
}

export const googleDriveAuth = new GoogleDriveAuth();
