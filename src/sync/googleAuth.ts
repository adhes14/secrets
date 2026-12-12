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

interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken(overrideConfig?: { prompt?: string }): void;
}

interface GoogleAccountsOAuth2 {
  initTokenClient(config: {
    client_id: string;
    scope: string;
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

let gsiScriptPromise: Promise<void> | null = null;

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

  isAuthenticated(): boolean {
    return Boolean(this.accessToken && Date.now() < this.expiresAtMs - EXPIRY_SAFETY_MARGIN_MS);
  }

  getAccessToken(): string | null {
    return this.isAuthenticated() ? this.accessToken : null;
  }

  clearToken(): void {
    this.accessToken = null;
    this.expiresAtMs = 0;
  }

  async requestAccessToken(clientId: string, interactive: boolean): Promise<string> {
    const trimmedClientId = clientId.trim();
    if (!trimmedClientId) {
      throw new GoogleAuthError(
        'NO_CLIENT_ID',
        'A Google OAuth Client ID is required before connecting Google Drive.'
      );
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new GoogleAuthError('OFFLINE', 'Cannot authorize Google Drive while offline.');
    }

    if (!interactive && this.isAuthenticated() && this.accessToken) {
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

      tokenClient.requestAccessToken({ prompt: interactive ? 'consent' : '' });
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
