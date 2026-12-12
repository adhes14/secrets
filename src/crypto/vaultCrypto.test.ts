import { describe, expect, it } from 'vitest';
import { base64ToBytes, bytesToBase64 } from './encoding';
import {
  changeMasterPassword,
  createVaultEnvelope,
  decryptVaultDataWithSession,
  encryptVaultData,
  unlockVaultEnvelope,
  VaultCryptoError,
  verifyMasterPassword,
} from './vaultCrypto';
import { createEmptyVaultData, type LoginEntry, type VaultEnvelope } from '../types/vault';
import { testFixture } from '../test-utils/fixtures';

// Lighter Argon2id parameters keep unit tests fast while testing the full KDF + AES-GCM path.
const FAST_TEST_KDF = {
  memoryKiB: 1024,
  iterations: 1,
  parallelism: 1,
  hashLength: 32,
};

function makeSampleVault() {
  const now = '2026-12-12T00:00:00.000Z';
  const vault = createEmptyVaultData(now);
  const entry: LoginEntry = {
    id: 'entry-1',
    type: 'login',
    title: 'GitHub',
    username: 'octocat@example.com',
    password: testFixture('sample-entry'),
    urls: ['https://github.com/login'],
    notes: 'Personal developer account',
    passwordHistory: [{ password: testFixture('sample-history'), changedAt: '2026-11-01T00:00:00.000Z' }],
    favorite: true,
    folderId: 'folder-work',
    tags: ['dev', 'git'],
    createdAt: now,
    updatedAt: now,
    revision: 1,
    deletedAt: null,
  };
  vault.entries.push(entry);
  vault.folders.push({
    id: 'folder-work',
    name: 'Work',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  });
  return vault;
}

describe('vaultCrypto', () => {
  it('creates, unlocks, updates, and re-encrypts a vault envelope', async () => {
    const sample = makeSampleVault();
    const { envelope, session } = await createVaultEnvelope(
      testFixture('vault-primary'),
      sample,
      FAST_TEST_KDF
    );

    expect(envelope.format).toBe('secrets-vault');
    expect(envelope.schemaVersion).toBe(1);
    expect(envelope.vaultId).toBe(session.vaultId);

    const unlocked = await unlockVaultEnvelope(envelope, testFixture('vault-primary'));
    expect(unlocked.data).toEqual(sample);

    const modified = structuredClone(unlocked.data);
    modified.entries[0].title = 'GitHub Enterprise';
    modified.updatedAt = '2026-12-12T01:00:00.000Z';

    const updatedEnvelope = await encryptVaultData(unlocked.session, modified);
    expect(updatedEnvelope.payload.iv).not.toBe(envelope.payload.iv);

    const reUnlocked = await unlockVaultEnvelope(updatedEnvelope, testFixture('vault-primary'));
    expect(reUnlocked.data).toEqual(modified);

    const decryptedWithSession = await decryptVaultDataWithSession(unlocked.session, updatedEnvelope);
    expect(decryptedWithSession).toEqual(modified);
  });

  it('rejects an incorrect master password with INVALID_PASSWORD', async () => {
    const { envelope } = await createVaultEnvelope(
      testFixture('vault-right'),
      makeSampleVault(),
      FAST_TEST_KDF
    );

    await expect(unlockVaultEnvelope(envelope, testFixture('vault-wrong'))).rejects.toMatchObject({
      name: 'VaultCryptoError',
      code: 'INVALID_PASSWORD',
    } satisfies Partial<VaultCryptoError>);

    expect(await verifyMasterPassword(envelope, testFixture('vault-wrong'))).toBe(false);
    expect(await verifyMasterPassword(envelope, testFixture('vault-right'))).toBe(true);
  });

  it('rejects tampered AAD headers and tampered ciphertext', async () => {
    const { envelope } = await createVaultEnvelope(
      testFixture('vault-aad'),
      makeSampleVault(),
      FAST_TEST_KDF
    );

    const tamperedVaultId: VaultEnvelope = {
      ...envelope,
      vaultId: '00000000-0000-4000-8000-000000000000',
    };
    await expect(unlockVaultEnvelope(tamperedVaultId, testFixture('vault-aad'))).rejects.toMatchObject({
      code: 'INVALID_PASSWORD',
    });

    const tamperedKdf: VaultEnvelope = {
      ...envelope,
      kdf: { ...envelope.kdf, iterations: envelope.kdf.iterations + 1 },
    };
    await expect(unlockVaultEnvelope(tamperedKdf, testFixture('vault-aad'))).rejects.toMatchObject({
      code: 'INVALID_PASSWORD',
    });

    const tamperedPayloadBytes = base64ToBytes(envelope.payload.ciphertext);
    tamperedPayloadBytes[0] ^= 0xff;
    const tamperedPayload: VaultEnvelope = {
      ...envelope,
      payload: {
        ...envelope.payload,
        ciphertext: bytesToBase64(tamperedPayloadBytes),
      },
    };
    await expect(unlockVaultEnvelope(tamperedPayload, testFixture('vault-aad'))).rejects.toMatchObject({
      code: 'CORRUPTED_VAULT',
    });
  });

  it('rotates master password while preserving vaultId and all vault data', async () => {
    const sample = makeSampleVault();
    const { envelope } = await createVaultEnvelope(
      testFixture('rotate-old'),
      sample,
      FAST_TEST_KDF
    );

    await expect(
      changeMasterPassword(
        envelope,
        testFixture('rotate-wrong-old'),
        testFixture('rotate-new'),
        FAST_TEST_KDF
      )
    ).rejects.toMatchObject({ code: 'INVALID_PASSWORD' });

    const rotated = await changeMasterPassword(
      envelope,
      testFixture('rotate-old'),
      testFixture('rotate-new'),
      FAST_TEST_KDF
    );
    expect(rotated.envelope.vaultId).toBe(envelope.vaultId);
    expect(rotated.envelope.kdf.salt).not.toBe(envelope.kdf.salt);
    expect(rotated.data).toEqual(sample);

    await expect(unlockVaultEnvelope(rotated.envelope, testFixture('rotate-old'))).rejects.toMatchObject({
      code: 'INVALID_PASSWORD',
    });

    const unlockedNew = await unlockVaultEnvelope(rotated.envelope, testFixture('rotate-new'));
    expect(unlockedNew.data).toEqual(sample);
  });

  it('supports optional DEK rotation during changeMasterPassword', async () => {
    const sample = makeSampleVault();
    const created = await createVaultEnvelope(
      testFixture('dek-old'),
      sample,
      FAST_TEST_KDF
    );

    const rotated = await changeMasterPassword(
      created.envelope,
      testFixture('dek-old'),
      testFixture('dek-new'),
      FAST_TEST_KDF,
      { rotateDek: true }
    );

    expect(rotated.envelope.vaultId).toBe(created.envelope.vaultId);
    expect(rotated.envelope.keyWrap.wrappedDek).not.toBe(created.envelope.keyWrap.wrappedDek);

    // The previous DEK session must no longer be able to decrypt the rotated payload
    await expect(
      decryptVaultDataWithSession(created.session, rotated.envelope)
    ).rejects.toMatchObject({ code: 'CORRUPTED_VAULT' });

    // The new password and new session decrypt cleanly
    const unlockedNew = await unlockVaultEnvelope(rotated.envelope, testFixture('dek-new'));
    expect(unlockedNew.data).toEqual(sample);
    expect(await decryptVaultDataWithSession(rotated.session, rotated.envelope)).toEqual(sample);
  });

  it('detects standard, high, maximum, and custom Argon2id KDF profiles', async () => {
    const { detectKdfProfile, getKdfProfileParams, KDF_PROFILES } = await import('./kdf');
    expect(detectKdfProfile(KDF_PROFILES.standard)).toBe('standard');
    expect(detectKdfProfile(KDF_PROFILES.high)).toBe('high');
    expect(detectKdfProfile(KDF_PROFILES.maximum)).toBe('maximum');
    expect(detectKdfProfile(FAST_TEST_KDF)).toBe('custom');

    expect(getKdfProfileParams('high')).toEqual({
      memoryKiB: 131072,
      iterations: 4,
      parallelism: 1,
      hashLength: 32,
    });
  });

  it('supports default production OWASP Argon2id parameters end-to-end', async () => {
    const sample = makeSampleVault();
    const { envelope } = await createVaultEnvelope(testFixture('production-kdf'), sample);
    expect(envelope.kdf.memoryKiB).toBe(65536);
    expect(envelope.kdf.iterations).toBe(3);
    expect(envelope.kdf.parallelism).toBe(1);

    const unlocked = await unlockVaultEnvelope(envelope, testFixture('production-kdf'));
    expect(unlocked.data).toEqual(sample);
  });
});
