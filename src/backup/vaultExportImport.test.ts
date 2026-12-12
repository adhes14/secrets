import { describe, expect, it } from 'vitest';
import { createVaultEnvelope } from '../crypto/vaultCrypto';
import { testFixture } from '../test-utils/fixtures';
import { createEmptyVaultData, type LoginEntry, type NoteEntry } from '../types/vault';
import {
  applyVaultImport,
  exportEncryptedVault,
  parseVaultEnvelopeJson,
  previewEncryptedImport,
} from './vaultExportImport';

const FAST_TEST_KDF = {
  memoryKiB: 1024,
  iterations: 1,
  parallelism: 1,
  hashLength: 32,
};

function makeLogin(id: string, title: string, password: string): LoginEntry {
  const now = '2026-12-10T10:00:00.000Z';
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
    createdAt: now,
    updatedAt: now,
    revision: 1,
    deletedAt: null,
  };
}

function makeNote(id: string, title: string): NoteEntry {
  const now = '2026-12-10T10:00:00.000Z';
  return {
    id,
    type: 'note',
    title,
    content: 'Secret note text',
    favorite: false,
    folderId: null,
    tags: [],
    createdAt: now,
    updatedAt: now,
    revision: 1,
    deletedAt: null,
  };
}

describe('vaultExportImport', () => {
  it('requires valid master password before exporting an encrypted backup', async () => {
    const data = createEmptyVaultData();
    data.entries.push(makeLogin('1', 'Email', testFixture('export-entry')));
    const { envelope } = await createVaultEnvelope(
      testFixture('export-master'),
      data,
      FAST_TEST_KDF
    );

    await expect(
      exportEncryptedVault(envelope, testFixture('wrong-master'))
    ).rejects.toMatchObject({
      code: 'INVALID_PASSWORD',
    });

    const exported = await exportEncryptedVault(envelope, testFixture('export-master'));
    expect(exported.filename).toMatch(/^secrets-backup-\d{4}-\d{2}-\d{2}\.vault\.json$/);
    const parsed = parseVaultEnvelopeJson(exported.json);
    expect(parsed.vaultId).toBe(envelope.vaultId);
  });

  it('previews and imports a backup encrypted with a different master password', async () => {
    const currentData = createEmptyVaultData();
    currentData.entries.push(makeLogin('local-1', 'Local Site', testFixture('local-entry')));

    const remoteBackupData = createEmptyVaultData();
    remoteBackupData.entries.push(makeLogin('backup-1', 'Backup Site', testFixture('backup-entry')));
    remoteBackupData.entries.push(makeNote('backup-2', 'SSH Key'));
    remoteBackupData.entries.push({
      ...makeNote('backup-3', 'Old Note'),
      deletedAt: '2026-12-11T00:00:00.000Z',
    });

    const { envelope: backupEnvelope } = await createVaultEnvelope(
      testFixture('backup-key'),
      remoteBackupData,
      FAST_TEST_KDF
    );
    const rawJson = JSON.stringify(backupEnvelope);

    await expect(
      previewEncryptedImport(rawJson, testFixture('wrong-backup-key'))
    ).rejects.toMatchObject({
      code: 'INVALID_PASSWORD',
    });

    const preview = await previewEncryptedImport(rawJson, testFixture('backup-key'));
    expect(preview.loginCount).toBe(1);
    expect(preview.noteCount).toBe(1);
    expect(preview.trashedCount).toBe(1);

    const merged = applyVaultImport(currentData, preview.data, 'merge');
    expect(merged.data.entries.map((e) => e.id).sort()).toEqual([
      'backup-1',
      'backup-2',
      'backup-3',
      'local-1',
    ]);

    const replaced = applyVaultImport(currentData, preview.data, 'replace');
    expect(replaced.data.entries.map((e) => e.id).sort()).toEqual([
      'backup-1',
      'backup-2',
      'backup-3',
    ]);
  });

  it('rejects malformed JSON or invalid vault envelope format', () => {
    expect(() => parseVaultEnvelopeJson('{not valid json')).toThrow(/not valid JSON/i);
    expect(() => parseVaultEnvelopeJson('{"format":"other"}')).toThrow(/Unsupported vault format/i);
  });
});
