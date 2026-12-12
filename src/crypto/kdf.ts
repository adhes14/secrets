import { argon2id } from 'hash-wasm';
import type { KdfParams } from '../types/vault';
import { base64ToBytes, bytesToBase64, randomBytes, toArrayBuffer, zeroBytes } from './encoding';

export type KdfSecurityProfile = 'standard' | 'high' | 'maximum';

export const KDF_PROFILES: Record<KdfSecurityProfile, Omit<KdfParams, 'salt'>> = {
  standard: {
    algorithm: 'argon2id',
    memoryKiB: 65536, // 64 MiB (OWASP recommended minimum for Argon2id)
    iterations: 3,
    parallelism: 1,
    hashLength: 32,
  },
  high: {
    algorithm: 'argon2id',
    memoryKiB: 131072, // 128 MiB
    iterations: 4,
    parallelism: 1,
    hashLength: 32,
  },
  maximum: {
    algorithm: 'argon2id',
    memoryKiB: 262144, // 256 MiB
    iterations: 4,
    parallelism: 1,
    hashLength: 32,
  },
};

export const DEFAULT_KDF_PARAMS: Omit<KdfParams, 'salt'> = KDF_PROFILES.standard;

export function getKdfProfileParams(
  profile: KdfSecurityProfile
): Omit<KdfParams, 'salt' | 'algorithm'> {
  const { memoryKiB, iterations, parallelism, hashLength } = KDF_PROFILES[profile];
  return { memoryKiB, iterations, parallelism, hashLength };
}

export function detectKdfProfile(kdf: Pick<KdfParams, 'memoryKiB' | 'iterations'>): KdfSecurityProfile | 'custom' {
  if (kdf.memoryKiB === KDF_PROFILES.standard.memoryKiB && kdf.iterations === KDF_PROFILES.standard.iterations) {
    return 'standard';
  }
  if (kdf.memoryKiB === KDF_PROFILES.high.memoryKiB && kdf.iterations === KDF_PROFILES.high.iterations) {
    return 'high';
  }
  if (kdf.memoryKiB === KDF_PROFILES.maximum.memoryKiB && kdf.iterations === KDF_PROFILES.maximum.iterations) {
    return 'maximum';
  }
  return 'custom';
}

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
