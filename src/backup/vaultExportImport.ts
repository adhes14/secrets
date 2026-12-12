import {
  assertValidEnvelopeStructure,
  unlockVaultEnvelope,
  VaultCryptoError,
  verifyMasterPassword,
} from '../crypto/vaultCrypto';
import { mergeVaults } from '../sync/mergeEngine';
import type { MergeResult } from '../types/sync';
import type { VaultData, VaultEnvelope } from '../types/vault';

export interface VaultImportPreview {
  vaultId: string;
  loginCount: number;
  noteCount: number;
  folderCount: number;
  trashedCount: number;
  data: VaultData;
}

export async function exportEncryptedVault(
  envelope: VaultEnvelope,
  masterPassword: string
): Promise<{ json: string; filename: string }> {
  const valid = await verifyMasterPassword(envelope, masterPassword);
  if (!valid) {
    throw new VaultCryptoError(
      'INVALID_PASSWORD',
      'Master password verification failed. Export canceled.'
    );
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  return {
    json: JSON.stringify(envelope, null, 2),
    filename: `secrets-backup-${dateStamp}.vault.json`,
  };
}

export function parseVaultEnvelopeJson(rawJson: string): VaultEnvelope {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new VaultCryptoError('INVALID_FORMAT', 'Selected file is not valid JSON.');
  }
  assertValidEnvelopeStructure(parsed);
  return parsed;
}

export async function previewEncryptedImport(
  rawJson: string,
  importPassword: string
): Promise<VaultImportPreview> {
  const envelope = parseVaultEnvelopeJson(rawJson);
  const { data } = await unlockVaultEnvelope(envelope, importPassword);

  const activeEntries = data.entries.filter((e) => !e.deletedAt);
  const trashedCount = data.entries.filter((e) => Boolean(e.deletedAt)).length;

  return {
    vaultId: envelope.vaultId,
    loginCount: activeEntries.filter((e) => e.type === 'login').length,
    noteCount: activeEntries.filter((e) => e.type === 'note').length,
    folderCount: data.folders.filter((f) => !f.deletedAt).length,
    trashedCount,
    data,
  };
}

export function applyVaultImport(
  currentVault: VaultData,
  importedData: VaultData,
  mode: 'merge' | 'replace',
  nowIso: string = new Date().toISOString()
): { data: VaultData; mergeSummary?: MergeResult } {
  if (mode === 'replace') {
    return {
      data: {
        ...structuredClone(importedData),
        updatedAt: nowIso,
      },
    };
  }

  const mergeResult = mergeVaults(null, currentVault, importedData, nowIso);
  return {
    data: mergeResult.merged,
    mergeSummary: mergeResult,
  };
}
