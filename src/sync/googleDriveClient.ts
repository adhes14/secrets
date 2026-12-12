import type { DriveFileMeta, SyncProvider } from '../types/sync';
import type { GoogleDriveAuth } from './googleAuth';

export const DRIVE_VAULT_FILENAME = 'vault.enc.json';
export const DRIVE_BACKUP_PREFIX = 'backup-';
export const DRIVE_BACKUP_SUFFIX = '.enc.json';

const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const FILE_FIELDS = 'id,name,modifiedTime,headRevisionId,md5Checksum,size';

export class OptimisticLockError extends Error {
  constructor(message = 'Remote file changed on another device before upload.') {
    super(message);
    this.name = 'OptimisticLockError';
  }
}

export class DriveAuthError extends Error {
  constructor(message = 'Google Drive session expired. Please reconnect.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export class DriveApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

interface RawDriveFile {
  id: string;
  name: string;
  modifiedTime?: string;
  headRevisionId?: string;
  md5Checksum?: string;
  size?: string;
}

function toDriveFileMeta(raw: RawDriveFile): DriveFileMeta {
  return {
    id: raw.id,
    name: raw.name,
    modifiedTime: raw.modifiedTime ?? new Date().toISOString(),
    revision: raw.headRevisionId || raw.md5Checksum || raw.modifiedTime || raw.id,
    size: raw.size ? Number(raw.size) : undefined,
  };
}

export class GoogleDriveClient implements SyncProvider {
  private readonly auth: GoogleDriveAuth;

  constructor(auth: GoogleDriveAuth) {
    this.auth = auth;
  }

  isAuthenticated(): boolean {
    return this.auth.isAuthenticated();
  }

  private getTokenOrThrow(): string {
    const token = this.auth.getAccessToken();
    if (!token) {
      throw new DriveAuthError('Google Drive authorization token is missing or expired.');
    }
    return token;
  }

  private async authorizedFetch(input: string, init: RequestInit = {}): Promise<Response> {
    const token = this.getTokenOrThrow();
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);

    const response = await fetch(input, { ...init, headers });
    if (response.status === 401) {
      this.auth.clearToken();
      throw new DriveAuthError('Google Drive access token expired. Please reconnect Drive.');
    }
    return response;
  }

  private async parseErrorMessage(response: Response): Promise<string> {
    try {
      const data = (await response.json()) as { error?: { message?: string } };
      return data?.error?.message || `Google Drive request failed (${response.status}).`;
    } catch {
      return `Google Drive request failed (${response.status}).`;
    }
  }

  private async getFileMetaById(fileId: string): Promise<DriveFileMeta> {
    const url = `${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?fields=${encodeURIComponent(FILE_FIELDS)}`;
    const res = await this.authorizedFetch(url);
    if (!res.ok) {
      throw new DriveApiError(res.status, await this.parseErrorMessage(res));
    }
    const raw = (await res.json()) as RawDriveFile;
    return toDriveFileMeta(raw);
  }

  private async findAppDataFileByName(name: string): Promise<DriveFileMeta | null> {
    const query = `name='${name.replace(/'/g, "\\'")}' and trashed=false`;
    const params = new URLSearchParams({
      spaces: 'appDataFolder',
      q: query,
      fields: `files(${FILE_FIELDS})`,
      orderBy: 'modifiedTime desc',
      pageSize: '5',
    });

    const res = await this.authorizedFetch(`${DRIVE_FILES_URL}?${params.toString()}`);
    if (!res.ok) {
      throw new DriveApiError(res.status, await this.parseErrorMessage(res));
    }
    const body = (await res.json()) as { files?: RawDriveFile[] };
    const first = body.files?.[0];
    return first ? toDriveFileMeta(first) : null;
  }

  private async createAppDataFile(name: string, content: string): Promise<DriveFileMeta> {
    const boundary = `secrets_boundary_${globalThis.crypto.randomUUID()}`;
    const metadata = JSON.stringify({
      name,
      parents: ['appDataFolder'],
      mimeType: 'application/json',
    });

    const multipartBody = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      metadata,
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      content,
      `--${boundary}--`,
      '',
    ].join('\r\n');

    const params = new URLSearchParams({
      uploadType: 'multipart',
      fields: FILE_FIELDS,
    });

    const res = await this.authorizedFetch(`${DRIVE_UPLOAD_URL}?${params.toString()}`, {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartBody,
    });

    if (!res.ok) {
      throw new DriveApiError(res.status, await this.parseErrorMessage(res));
    }
    return toDriveFileMeta((await res.json()) as RawDriveFile);
  }

  async getVaultFileMeta(): Promise<DriveFileMeta | null> {
    return this.findAppDataFileByName(DRIVE_VAULT_FILENAME);
  }

  async downloadFile(fileId: string): Promise<string> {
    const url = `${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?alt=media`;
    const res = await this.authorizedFetch(url);
    if (!res.ok) {
      throw new DriveApiError(res.status, await this.parseErrorMessage(res));
    }
    return res.text();
  }

  async createVaultFile(content: string): Promise<DriveFileMeta> {
    return this.createAppDataFile(DRIVE_VAULT_FILENAME, content);
  }

  async updateVaultFile(
    fileId: string,
    content: string,
    expectedRevision: string
  ): Promise<DriveFileMeta> {
    const currentMeta = await this.getFileMetaById(fileId);
    if (currentMeta.revision !== expectedRevision) {
      throw new OptimisticLockError();
    }

    const params = new URLSearchParams({
      uploadType: 'media',
      fields: FILE_FIELDS,
    });

    const res = await this.authorizedFetch(
      `${DRIVE_UPLOAD_URL}/${encodeURIComponent(fileId)}?${params.toString()}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json; charset=UTF-8',
        },
        body: content,
      }
    );

    if (res.status === 412) {
      throw new OptimisticLockError();
    }
    if (!res.ok) {
      throw new DriveApiError(res.status, await this.parseErrorMessage(res));
    }
    return toDriveFileMeta((await res.json()) as RawDriveFile);
  }

  async listDailyBackups(): Promise<DriveFileMeta[]> {
    const params = new URLSearchParams({
      spaces: 'appDataFolder',
      q: `name contains '${DRIVE_BACKUP_PREFIX}' and trashed=false`,
      fields: `files(${FILE_FIELDS})`,
      orderBy: 'name desc',
      pageSize: '50',
    });

    const res = await this.authorizedFetch(`${DRIVE_FILES_URL}?${params.toString()}`);
    if (!res.ok) {
      throw new DriveApiError(res.status, await this.parseErrorMessage(res));
    }
    const body = (await res.json()) as { files?: RawDriveFile[] };
    const pattern = /^backup-\d{4}-\d{2}-\d{2}\.enc\.json$/;
    return (body.files ?? [])
      .filter((f) => pattern.test(f.name))
      .map(toDriveFileMeta)
      .sort((a, b) => b.name.localeCompare(a.name));
  }

  async createDailyBackup(dateStr: string, content: string): Promise<DriveFileMeta> {
    const filename = `${DRIVE_BACKUP_PREFIX}${dateStr}${DRIVE_BACKUP_SUFFIX}`;
    const existing = await this.findAppDataFileByName(filename);
    if (existing) {
      return this.updateVaultFile(existing.id, content, existing.revision);
    }
    return this.createAppDataFile(filename, content);
  }

  async deleteFile(fileId: string): Promise<void> {
    const res = await this.authorizedFetch(`${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}`, {
      method: 'DELETE',
    });
    if (!res.ok && res.status !== 404) {
      throw new DriveApiError(res.status, await this.parseErrorMessage(res));
    }
  }

  async getConnectedUserEmail(): Promise<string | null> {
    try {
      const res = await this.authorizedFetch(
        'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)'
      );
      if (!res.ok) return null;
      const body = (await res.json()) as { user?: { emailAddress?: string } };
      const email = body?.user?.emailAddress?.trim();
      return email || null;
    } catch {
      return null;
    }
  }
}
