import { argon2id } from 'hash-wasm';
import type { KdfParams } from '../types/vault';
import { base64ToBytes, bytesToBase64, randomBytes, toArrayBuffer, zeroBytes } from './encoding';

export const DEFAULT_KDF_PARAMS: Omit<KdfParams, 'salt'> = {
  algorithm: 'argon2id',
  memoryKiB: 65536, // 64 MiB (OWASP recommended minimum for Argon2id)
  iterations: 3,
  parallelism: 1,
  hashLength: 32,
};

export function createKdfParams(overrides?: Partial<Omit<KdfParams, 'salt' | 'algorithm'>>): KdfParams {
  return {
    algorithm: 'argon2id',
    salt: bytesToBase64(randomBytes(16)),
    memoryKiB: overrides?.memoryKiB ?? DEFAULT_KDF_PARAMS.memoryKiB,
    iterations: overrides?.iterations ?? DEFAULT_KDF_PARAMS.iterations,
    parallelism: overrides?.parallelism ?? DEFAULT_KDF_PARAMS.parallelism,
    hashLength: overrides?.hashLength ?? DEFAULT_KDF_PARAMS.hashLength,
  };
}

export async function deriveKek(password: string, kdf: KdfParams): Promise<CryptoKey> {
  if (kdf.algorithm !== 'argon2id') {
    throw new Error(`Unsupported KDF algorithm: ${String(kdf.algorithm)}`);
  }

  const saltBytes = base64ToBytes(kdf.salt);
  const rawKey = await argon2id({
    password,
    salt: saltBytes,
    parallelism: kdf.parallelism,
    iterations: kdf.iterations,
    memorySize: kdf.memoryKiB,
    hashLength: kdf.hashLength,
    outputType: 'binary',
  });

  try {
    return await globalThis.crypto.subtle.importKey(
      'raw',
      toArrayBuffer(rawKey),
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  } finally {
    zeroBytes(rawKey);
    zeroBytes(saltBytes);
  }
}
