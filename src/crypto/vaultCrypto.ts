import type {
  KdfParams,
  KeyWrapBlock,
  VaultData,
  VaultEnvelope,
  VaultEnvelopeHeader,
} from '../types/vault';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToUtf8,
  canonicalJsonBytes,
  randomBytes,
  toArrayBuffer,
  utf8ToBytes,
  zeroBytes,
} from './encoding';
import { createKdfParams, deriveKek } from './kdf';

export type VaultCryptoErrorCode =
  | 'INVALID_PASSWORD'
  | 'CORRUPTED_VAULT'
  | 'INVALID_FORMAT'
  | 'VAULT_MISMATCH';

export class VaultCryptoError extends Error {
  readonly code: VaultCryptoErrorCode;

  constructor(code: VaultCryptoErrorCode, message: string) {
    super(message);
    this.name = 'VaultCryptoError';
    this.code = code;
  }
}

export interface UnlockedVaultSession {
  vaultId: string;
  kdf: KdfParams;
  keyWrap: KeyWrapBlock;
  dek: CryptoKey;
}

function buildKeyWrapAad(header: VaultEnvelopeHeader): Uint8Array {
  return canonicalJsonBytes({
    format: header.format,
    schemaVersion: header.schemaVersion,
    vaultId: header.vaultId,
    kdf: header.kdf,
  });
}

function buildPayloadAad(header: VaultEnvelopeHeader, keyWrap: KeyWrapBlock): Uint8Array {
  return canonicalJsonBytes({
    format: header.format,
    schemaVersion: header.schemaVersion,
    vaultId: header.vaultId,
    kdf: header.kdf,
    keyWrap,
  });
}

export function assertValidEnvelopeStructure(input: unknown): asserts input is VaultEnvelope {
  if (!input || typeof input !== 'object') {
    throw new VaultCryptoError('INVALID_FORMAT', 'Vault envelope must be a JSON object.');
  }
  const obj = input as Record<string, unknown>;
  if (obj.format !== 'secrets-vault' || obj.schemaVersion !== 1) {
    throw new VaultCryptoError('INVALID_FORMAT', 'Unsupported vault format or schema version.');
  }
  if (typeof obj.vaultId !== 'string' || obj.vaultId.length === 0) {
    throw new VaultCryptoError('INVALID_FORMAT', 'Missing vault identifier.');
  }
  const kdf = obj.kdf as Record<string, unknown> | undefined;
  if (
    !kdf ||
    kdf.algorithm !== 'argon2id' ||
    typeof kdf.salt !== 'string' ||
    typeof kdf.memoryKiB !== 'number' ||
    typeof kdf.iterations !== 'number' ||
    typeof kdf.parallelism !== 'number' ||
    typeof kdf.hashLength !== 'number'
  ) {
    throw new VaultCryptoError('INVALID_FORMAT', 'Invalid key derivation parameters in vault envelope.');
  }
  const keyWrap = obj.keyWrap as Record<string, unknown> | undefined;
  if (
    !keyWrap ||
    keyWrap.algorithm !== 'AES-256-GCM' ||
    typeof keyWrap.iv !== 'string' ||
    typeof keyWrap.wrappedDek !== 'string'
  ) {
    throw new VaultCryptoError('INVALID_FORMAT', 'Invalid key wrap metadata in vault envelope.');
  }
  const payload = obj.payload as Record<string, unknown> | undefined;
  if (
    !payload ||
    payload.algorithm !== 'AES-256-GCM' ||
    typeof payload.iv !== 'string' ||
    typeof payload.ciphertext !== 'string'
  ) {
    throw new VaultCryptoError('INVALID_FORMAT', 'Invalid encrypted payload metadata in vault envelope.');
  }
}

async function importDek(rawDek: Uint8Array): Promise<CryptoKey> {
  return globalThis.crypto.subtle.importKey(
    'raw',
    toArrayBuffer(rawDek),
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function wrapRawDek(
  kek: CryptoKey,
  rawDek: Uint8Array,
  header: VaultEnvelopeHeader
): Promise<KeyWrapBlock> {
  const wrapIv = randomBytes(12);
  const aad = buildKeyWrapAad(header);
  const wrappedBuffer = await globalThis.crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBuffer(wrapIv),
      additionalData: toArrayBuffer(aad),
      tagLength: 128,
    },
    kek,
    toArrayBuffer(rawDek)
  );
  return {
    algorithm: 'AES-256-GCM',
    iv: bytesToBase64(wrapIv),
    wrappedDek: bytesToBase64(new Uint8Array(wrappedBuffer)),
  };
}

async function unwrapRawDek(envelope: VaultEnvelope, kek: CryptoKey): Promise<Uint8Array> {
  const aad = buildKeyWrapAad({
    format: envelope.format,
    schemaVersion: envelope.schemaVersion,
    vaultId: envelope.vaultId,
    kdf: envelope.kdf,
  });
  try {
    const iv = base64ToBytes(envelope.keyWrap.iv);
    const wrapped = base64ToBytes(envelope.keyWrap.wrappedDek);
    const plainBuffer = await globalThis.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: toArrayBuffer(aad),
        tagLength: 128,
      },
      kek,
      toArrayBuffer(wrapped)
    );
    return new Uint8Array(plainBuffer);
  } catch {
    throw new VaultCryptoError('INVALID_PASSWORD', 'Incorrect master password or modified key header.');
  }
}

async function encryptPayload(
  dek: CryptoKey,
  header: VaultEnvelopeHeader,
  keyWrap: KeyWrapBlock,
  data: VaultData
): Promise<VaultEnvelope> {
  const dataIv = randomBytes(12);
  const aad = buildPayloadAad(header, keyWrap);
  const plaintext = utf8ToBytes(JSON.stringify(data));
  try {
    const ciphertextBuffer = await globalThis.crypto.subtle.encrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(dataIv),
        additionalData: toArrayBuffer(aad),
        tagLength: 128,
      },
      dek,
      toArrayBuffer(plaintext)
    );
    return {
      format: header.format,
      schemaVersion: header.schemaVersion,
      vaultId: header.vaultId,
      kdf: header.kdf,
      keyWrap,
      payload: {
        algorithm: 'AES-256-GCM',
        iv: bytesToBase64(dataIv),
        ciphertext: bytesToBase64(new Uint8Array(ciphertextBuffer)),
      },
    };
  } finally {
    zeroBytes(plaintext);
  }
}

async function decryptPayload(dek: CryptoKey, envelope: VaultEnvelope): Promise<VaultData> {
  const aad = buildPayloadAad(
    {
      format: envelope.format,
      schemaVersion: envelope.schemaVersion,
      vaultId: envelope.vaultId,
      kdf: envelope.kdf,
    },
    envelope.keyWrap
  );
  try {
    const iv = base64ToBytes(envelope.payload.iv);
    const ciphertext = base64ToBytes(envelope.payload.ciphertext);
    const plainBuffer = await globalThis.crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBuffer(iv),
        additionalData: toArrayBuffer(aad),
        tagLength: 128,
      },
      dek,
      toArrayBuffer(ciphertext)
    );
    const plainBytes = new Uint8Array(plainBuffer);
    try {
      const jsonText = bytesToUtf8(plainBytes);
      return JSON.parse(jsonText) as VaultData;
    } finally {
      zeroBytes(plainBytes);
    }
  } catch {
    throw new VaultCryptoError(
      'CORRUPTED_VAULT',
      'Vault payload integrity check failed. Data may be corrupted or tampered with.'
    );
  }
}

export async function createVaultEnvelope(
  masterPassword: string,
  initialData: VaultData,
  kdfOverrides?: Partial<Omit<KdfParams, 'salt' | 'algorithm'>>
): Promise<{ envelope: VaultEnvelope; session: UnlockedVaultSession }> {
  const vaultId = globalThis.crypto.randomUUID();
  const kdf = createKdfParams(kdfOverrides);
  const header: VaultEnvelopeHeader = {
    format: 'secrets-vault',
    schemaVersion: 1,
    vaultId,
    kdf,
  };

  const kek = await deriveKek(masterPassword, kdf);
  const rawDek = randomBytes(32);

  try {
    const keyWrap = await wrapRawDek(kek, rawDek, header);
    const dek = await importDek(rawDek);
    const envelope = await encryptPayload(dek, header, keyWrap, initialData);
    return {
      envelope,
      session: {
        vaultId,
        kdf,
        keyWrap,
        dek,
      },
    };
  } finally {
    zeroBytes(rawDek);
  }
}

export async function unlockVaultEnvelope(
  envelope: VaultEnvelope,
  masterPassword: string
): Promise<{ data: VaultData; session: UnlockedVaultSession }> {
  assertValidEnvelopeStructure(envelope);
  const kek = await deriveKek(masterPassword, envelope.kdf);
  const rawDek = await unwrapRawDek(envelope, kek);

  try {
    const dek = await importDek(rawDek);
    const data = await decryptPayload(dek, envelope);
    return {
      data,
      session: {
        vaultId: envelope.vaultId,
        kdf: envelope.kdf,
        keyWrap: envelope.keyWrap,
        dek,
      },
    };
  } finally {
    zeroBytes(rawDek);
  }
}

export async function encryptVaultData(
  session: UnlockedVaultSession,
  data: VaultData
): Promise<VaultEnvelope> {
  const header: VaultEnvelopeHeader = {
    format: 'secrets-vault',
    schemaVersion: 1,
    vaultId: session.vaultId,
    kdf: session.kdf,
  };
  return encryptPayload(session.dek, header, session.keyWrap, data);
}

export async function decryptVaultDataWithSession(
  session: UnlockedVaultSession,
  envelope: VaultEnvelope
): Promise<VaultData> {
  assertValidEnvelopeStructure(envelope);
  if (envelope.vaultId !== session.vaultId) {
    throw new VaultCryptoError(
      'VAULT_MISMATCH',
      'Remote vault belongs to a different vault identifier.'
    );
  }
  return decryptPayload(session.dek, envelope);
}

export async function verifyMasterPassword(
  envelope: VaultEnvelope,
  masterPassword: string
): Promise<boolean> {
  try {
    assertValidEnvelopeStructure(envelope);
    const kek = await deriveKek(masterPassword, envelope.kdf);
    const rawDek = await unwrapRawDek(envelope, kek);
    zeroBytes(rawDek);
    return true;
  } catch {
    return false;
  }
}

export interface ChangeMasterPasswordOptions {
  rotateDek?: boolean;
}

export async function changeMasterPassword(
  envelope: VaultEnvelope,
  currentPassword: string,
  newPassword: string,
  kdfOverrides?: Partial<Omit<KdfParams, 'salt' | 'algorithm'>>,
  options?: ChangeMasterPasswordOptions
): Promise<{ envelope: VaultEnvelope; session: UnlockedVaultSession; data: VaultData }> {
  assertValidEnvelopeStructure(envelope);
  const currentKek = await deriveKek(currentPassword, envelope.kdf);
  const currentRawDek = await unwrapRawDek(envelope, currentKek);
  let nextRawDek: Uint8Array | null = null;

  try {
    const currentDek = await importDek(currentRawDek);
    const data = await decryptPayload(currentDek, envelope);

    const newKdf = createKdfParams(kdfOverrides);
    const newHeader: VaultEnvelopeHeader = {
      format: 'secrets-vault',
      schemaVersion: 1,
      vaultId: envelope.vaultId,
      kdf: newKdf,
    };

    const newKek = await deriveKek(newPassword, newKdf);
    let activeRawDek = currentRawDek;
    let activeDek = currentDek;

    if (options?.rotateDek) {
      nextRawDek = randomBytes(32);
      activeRawDek = nextRawDek;
      activeDek = await importDek(nextRawDek);
    }

    const newKeyWrap = await wrapRawDek(newKek, activeRawDek, newHeader);
    const newEnvelope = await encryptPayload(activeDek, newHeader, newKeyWrap, data);

    return {
      envelope: newEnvelope,
      session: {
        vaultId: envelope.vaultId,
        kdf: newKdf,
        keyWrap: newKeyWrap,
        dek: activeDek,
      },
      data,
    };
  } finally {
    zeroBytes(currentRawDek);
    if (nextRawDek) {
      zeroBytes(nextRawDek);
    }
  }
}
