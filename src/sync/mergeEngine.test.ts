import { describe, expect, it } from 'vitest';
import {
  mergeVaults,
  resolveConflictKeepBoth,
  resolveConflictKeepMain,
  resolveConflictUseCopy,
} from './mergeEngine';
import {
  createEmptyVaultData,
  type LoginEntry,
  type NoteEntry,
  type VaultData,
  type VaultFolder,
} from '../types/vault';
import { testFixture } from '../test-utils/fixtures';

function makeLogin(overrides: Partial<LoginEntry> & { id: string }): LoginEntry {
  const now = '2026-12-10T10:00:00.000Z';
  return {
    type: 'login',
    title: 'Example Service',
    username: 'user@example.com',
    password: testFixture('default-entry'),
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
    ...overrides,
  };
}

function makeNote(overrides: Partial<NoteEntry> & { id: string }): NoteEntry {
  const now = '2026-12-10T10:00:00.000Z';
  return {
    type: 'note',
    title: 'Recovery Codes',
    content: 'CODE-1234',
    favorite: false,
    folderId: null,
    tags: [],
    createdAt: now,
    updatedAt: now,
    revision: 1,
    deletedAt: null,
    ...overrides,
  };
}

function makeVault(entries: VaultData['entries'], folders: VaultFolder[] = [], updatedAt = '2026-12-10T10:00:00.000Z'): VaultData {
  return {
    ...createEmptyVaultData(updatedAt),
    entries,
    folders,
  };
}

describe('mergeEngine (3-way merge)', () => {
  it('merges disjoint additions from local and remote without conflicts', () => {
    const baseEntry = makeLogin({ id: 'e1', title: 'Base' });
    const base = makeVault([baseEntry]);
    const local = makeVault([baseEntry, makeLogin({ id: 'e2', title: 'Local Only' })]);
    const remote = makeVault([baseEntry, makeNote({ id: 'n1', title: 'Remote Note' })]);

    const result = mergeVaults(base, local, remote);
    expect(result.conflictsCreated).toBe(0);
    expect(result.entriesAdded).toBe(1);
    expect(result.merged.entries.map((e) => e.id).sort()).toEqual(['e1', 'e2', 'n1']);
  });

  it('propagates soft-delete tombstones cleanly and prevents deleted entries from resurrecting', () => {
    const baseEntry = makeLogin({ id: 'e1', title: 'Old Account' });
    const base = makeVault([baseEntry]);

    // Local deleted e1 while remote did not touch e1
    const local = makeVault([
      makeLogin({ id: 'e1', title: 'Old Account', deletedAt: '2026-12-11T12:00:00.000Z', updatedAt: '2026-12-11T12:00:00.000Z', revision: 2 }),
    ]);
    const remote = makeVault([baseEntry]);

    const res1 = mergeVaults(base, local, remote);
    expect(res1.conflictsCreated).toBe(0);
    expect(res1.entriesDeleted).toBe(1);
    expect(res1.merged.entries[0].deletedAt).toBe('2026-12-11T12:00:00.000Z');

    // Remote deleted e1 while local was untouched
    const res2 = mergeVaults(base, remote, local);
    expect(res2.conflictsCreated).toBe(0);
    expect(res2.entriesDeleted).toBe(1);
    expect(res2.merged.entries[0].deletedAt).toBe('2026-12-11T12:00:00.000Z');
  });

  it('does not create a conflict when both devices make identical edits', () => {
    const baseEntry = makeLogin({ id: 'e1', password: testFixture('old-value') });
    const base = makeVault([baseEntry]);

    const local = makeVault([
      makeLogin({
        id: 'e1',
        password: testFixture('same-new-value'),
        updatedAt: '2026-12-11T10:00:00.000Z',
        revision: 2,
      }),
    ]);
    const remote = makeVault([
      makeLogin({
        id: 'e1',
        password: testFixture('same-new-value'),
        updatedAt: '2026-12-11T10:05:00.000Z',
        revision: 2,
      }),
    ]);

    const res = mergeVaults(base, local, remote);
    expect(res.conflictsCreated).toBe(0);
    expect(res.merged.entries).toHaveLength(1);
    expect((res.merged.entries[0] as LoginEntry).password).toBe(testFixture('same-new-value'));
  });

  it('creates a conflict copy on concurrent edits while preserving newer version and merging password history', () => {
    const baseEntry = makeLogin({
      id: 'e1',
      password: testFixture('v1'),
      passwordHistory: [{ password: testFixture('v0'), changedAt: '2026-12-01T00:00:00.000Z' }],
    });
    const base = makeVault([baseEntry]);

    const local = makeVault([
      makeLogin({
        id: 'e1',
        password: testFixture('local-new'),
        updatedAt: '2026-12-11T08:00:00.000Z',
        revision: 2,
        passwordHistory: [
          { password: testFixture('v1'), changedAt: '2026-12-11T08:00:00.000Z' },
          { password: testFixture('v0'), changedAt: '2026-12-01T00:00:00.000Z' },
        ],
      }),
    ]);

    const remote = makeVault([
      makeLogin({
        id: 'e1',
        password: testFixture('remote-newer'),
        updatedAt: '2026-12-11T09:00:00.000Z',
        revision: 2,
        passwordHistory: [
          { password: testFixture('v1'), changedAt: '2026-12-11T09:00:00.000Z' },
          { password: testFixture('v0'), changedAt: '2026-12-01T00:00:00.000Z' },
        ],
      }),
    ]);

    const res = mergeVaults(base, local, remote);
    expect(res.conflictsCreated).toBe(1);
    expect(res.merged.entries).toHaveLength(2);

    const primary = res.merged.entries.find((e) => e.id === 'e1') as LoginEntry;
    const conflictCopy = res.merged.entries.find((e) => e.conflictOf === 'e1') as LoginEntry;

    expect(primary.password).toBe(testFixture('remote-newer'));
    expect(primary.passwordHistory.length).toBe(3); // deduplicated v1(09:00), v1(08:00), v0
    expect(conflictCopy).toBeDefined();
    expect(conflictCopy.password).toBe(testFixture('local-new'));
    expect(conflictCopy.conflictReason).toBe('concurrent-edit');
    expect(conflictCopy.deletedAt).toBeNull();
  });

  it('preserves live edits over concurrent deletion and flags an edit-vs-delete conflict copy', () => {
    const baseEntry = makeLogin({ id: 'e1', title: 'Bank', password: testFixture('initial') });
    const base = makeVault([baseEntry]);

    const localEdited = makeVault([
      makeLogin({
        id: 'e1',
        title: 'Bank',
        password: testFixture('updated-bank'),
        updatedAt: '2026-12-11T08:00:00.000Z',
        revision: 2,
      }),
    ]);
    const remoteDeleted = makeVault([
      makeLogin({
        id: 'e1',
        title: 'Bank',
        password: testFixture('initial'),
        deletedAt: '2026-12-11T09:00:00.000Z',
        updatedAt: '2026-12-11T09:00:00.000Z',
        revision: 2,
      }),
    ]);

    const res = mergeVaults(base, localEdited, remoteDeleted);
    expect(res.conflictsCreated).toBe(1);
    const primary = res.merged.entries.find((e) => e.id === 'e1') as LoginEntry;
    const copy = res.merged.entries.find((e) => e.conflictOf === 'e1') as LoginEntry;

    expect(primary.deletedAt).toBeNull();
    expect(primary.password).toBe(testFixture('updated-bank'));
    expect(copy.conflictReason).toBe('edit-vs-delete');
    expect(copy.deletedAt).toBeNull();
    expect(copy.password).toBe(testFixture('initial'));
  });

  it('supports null-base merging for initial device sync or encrypted backup imports', () => {
    const local = makeVault([
      makeLogin({ id: 'e1', password: testFixture('side-a'), updatedAt: '2026-12-10T10:00:00.000Z' }),
    ]);
    const remote = makeVault([
      makeLogin({ id: 'e1', password: testFixture('side-b'), updatedAt: '2026-12-10T11:00:00.000Z' }),
      makeNote({ id: 'n2', title: 'WiFi' }),
    ]);

    const res = mergeVaults(null, local, remote);
    expect(res.conflictsCreated).toBe(1);
    expect(res.entriesAdded).toBe(1);
    expect(res.merged.entries).toHaveLength(3);
  });

  it('resolves conflicts cleanly with KeepMain, UseCopy, and KeepBoth helpers', () => {
    const base = makeVault([makeLogin({ id: 'e1', password: testFixture('base-old') })]);
    const local = makeVault([
      makeLogin({
        id: 'e1',
        password: testFixture('local-version'),
        updatedAt: '2026-12-11T08:00:00.000Z',
        revision: 2,
      }),
    ]);
    const remote = makeVault([
      makeLogin({
        id: 'e1',
        password: testFixture('remote-version'),
        updatedAt: '2026-12-11T09:00:00.000Z',
        revision: 2,
      }),
    ]);

    const merged = mergeVaults(base, local, remote).merged;
    const copy = merged.entries.find((e) => e.conflictOf === 'e1')!;

    // 1. KeepMain soft-deletes the conflict copy
    const keptMain = resolveConflictKeepMain(merged, copy.id);
    expect(keptMain.entries.find((e) => e.id === copy.id)?.deletedAt).not.toBeNull();
    expect((keptMain.entries.find((e) => e.id === 'e1') as LoginEntry).password).toBe(
      testFixture('remote-version')
    );

    // 2. UseCopy promotes copy fields to primary and saves displaced password to history
    const usedCopy = resolveConflictUseCopy(merged, copy.id);
    const promoted = usedCopy.entries.find((e) => e.id === 'e1') as LoginEntry;
    expect(promoted.password).toBe(testFixture('local-version'));
    expect(promoted.passwordHistory.some((h) => h.password === testFixture('remote-version'))).toBe(
      true
    );
    expect(usedCopy.entries.find((e) => e.id === copy.id)?.deletedAt).not.toBeNull();

    // 3. KeepBoth clears conflictOf and converts copy into an independent entry
    const keptBoth = resolveConflictKeepBoth(merged, copy.id);
    const independent = keptBoth.entries.find((e) => e.id === copy.id) as LoginEntry;
    expect(independent.conflictOf).toBeNull();
    expect(independent.deletedAt).toBeNull();
    expect(independent.title).toContain('(Conflict Copy)');
  });

  it('merges folders via 3-way merge', () => {
    const f1: VaultFolder = {
      id: 'f1',
      name: 'Personal',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      deletedAt: null,
    };
    const base = makeVault([], [f1]);
    const local = makeVault([], [
      { ...f1, name: 'Personal Vault', updatedAt: '2026-12-11T08:00:00.000Z' },
    ]);
    const remote = makeVault([], [
      f1,
      {
        id: 'f2',
        name: 'Work',
        createdAt: '2026-12-11T09:00:00.000Z',
        updatedAt: '2026-12-11T09:00:00.000Z',
        deletedAt: null,
      },
    ]);

    const res = mergeVaults(base, local, remote);
    expect(res.merged.folders).toHaveLength(2);
    expect(res.merged.folders.find((f) => f.id === 'f1')?.name).toBe('Personal Vault');
    expect(res.merged.folders.find((f) => f.id === 'f2')?.name).toBe('Work');
  });
});
