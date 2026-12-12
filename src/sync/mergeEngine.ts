import type { MergeResult } from '../types/sync';
import type {
  ConflictReason,
  LoginEntry,
  PasswordHistoryItem,
  VaultData,
  VaultEntry,
  VaultFolder,
} from '../types/vault';

function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.map((t) => t.trim()).filter(Boolean))].sort();
}

function normalizeUrls(urls: string[]): string[] {
  return urls.map((u) => u.trim()).filter(Boolean);
}

export function areEntriesContentEqual(a: VaultEntry, b: VaultEntry): boolean {
  if (a.type !== b.type) return false;
  if (a.title !== b.title) return false;
  if (a.favorite !== b.favorite) return false;
  if ((a.folderId ?? null) !== (b.folderId ?? null)) return false;
  if (Boolean(a.deletedAt) !== Boolean(b.deletedAt)) return false;

  const tagsA = normalizeTags(a.tags);
  const tagsB = normalizeTags(b.tags);
  if (tagsA.length !== tagsB.length || tagsA.some((tag, i) => tag !== tagsB[i])) {
    return false;
  }

  if (a.type === 'login' && b.type === 'login') {
    if (a.username !== b.username) return false;
    if (a.password !== b.password) return false;
    if (a.notes !== b.notes) return false;
    const urlsA = normalizeUrls(a.urls);
    const urlsB = normalizeUrls(b.urls);
    if (urlsA.length !== urlsB.length || urlsA.some((u, i) => u !== urlsB[i])) {
      return false;
    }
    return true;
  }

  if (a.type === 'note' && b.type === 'note') {
    return a.content === b.content;
  }

  return false;
}

export function mergePasswordHistory(
  a: PasswordHistoryItem[],
  b: PasswordHistoryItem[],
  maxItems: number = 10
): PasswordHistoryItem[] {
  const seen = new Set<string>();
  const combined: PasswordHistoryItem[] = [];

  for (const item of [...a, ...b]) {
    const key = `${item.password}\u0000${item.changedAt}`;
    if (!seen.has(key)) {
      seen.add(key);
      combined.push({ password: item.password, changedAt: item.changedAt });
    }
  }

  combined.sort((x, y) => y.changedAt.localeCompare(x.changedAt));
  return combined.slice(0, maxItems);
}

function pickNewerEntry(a: VaultEntry, b: VaultEntry): [VaultEntry, VaultEntry] {
  if (a.updatedAt > b.updatedAt) return [a, b];
  if (b.updatedAt > a.updatedAt) return [b, a];
  if (a.revision > b.revision) return [a, b];
  if (b.revision > a.revision) return [b, a];
  return a.title.localeCompare(b.title) >= 0 ? [a, b] : [b, a];
}

function finalizeMergedPrimary(primary: VaultEntry, secondary: VaultEntry): VaultEntry {
  if (primary.type === 'login' && secondary.type === 'login') {
    return {
      ...primary,
      passwordHistory: mergePasswordHistory(primary.passwordHistory, secondary.passwordHistory),
      revision: Math.max(primary.revision, secondary.revision),
    };
  }
  return {
    ...primary,
    revision: Math.max(primary.revision, secondary.revision),
  };
}

function createConflictCopy(
  source: VaultEntry,
  primaryId: string,
  reason: ConflictReason,
  nowIso: string
): VaultEntry {
  return {
    ...structuredClone(source),
    id: globalThis.crypto.randomUUID(),
    deletedAt: null,
    conflictOf: primaryId,
    conflictReason: reason,
    conflictDetectedAt: nowIso,
    updatedAt: source.updatedAt,
  };
}

function areFoldersContentEqual(a: VaultFolder, b: VaultFolder): boolean {
  return a.name === b.name && Boolean(a.deletedAt) === Boolean(b.deletedAt);
}

function mergeFolders(
  baseFolders: VaultFolder[],
  localFolders: VaultFolder[],
  remoteFolders: VaultFolder[]
): VaultFolder[] {
  const baseMap = new Map(baseFolders.map((f) => [f.id, f]));
  const localMap = new Map(localFolders.map((f) => [f.id, f]));
  const remoteMap = new Map(remoteFolders.map((f) => [f.id, f]));

  const allIds = new Set([...baseMap.keys(), ...localMap.keys(), ...remoteMap.keys()]);
  const merged: VaultFolder[] = [];

  for (const id of allIds) {
    const b = baseMap.get(id);
    const l = localMap.get(id);
    const r = remoteMap.get(id);

    if (l && !r) {
      merged.push(l);
      continue;
    }
    if (!l && r) {
      merged.push(r);
      continue;
    }
    if (!l || !r) continue;

    if (!b) {
      if (Boolean(l.deletedAt) !== Boolean(r.deletedAt)) {
        merged.push(l.deletedAt ? r : l);
      } else {
        merged.push(l.updatedAt >= r.updatedAt ? l : r);
      }
      continue;
    }

    const localChanged = !areFoldersContentEqual(b, l);
    const remoteChanged = !areFoldersContentEqual(b, r);

    if (localChanged && !remoteChanged) {
      merged.push(l);
    } else if (!localChanged && remoteChanged) {
      merged.push(r);
    } else if (Boolean(l.deletedAt) !== Boolean(r.deletedAt)) {
      // Edit vs delete: preserve live folder
      merged.push(l.deletedAt ? r : l);
    } else {
      merged.push(l.updatedAt >= r.updatedAt ? l : r);
    }
  }

  return merged.sort((a, b) => a.name.localeCompare(b.name));
}

export function mergeVaults(
  base: VaultData | null,
  local: VaultData,
  remote: VaultData,
  nowIso: string = new Date().toISOString()
): MergeResult {
  const basePrimary = new Map<string, VaultEntry>();
  const baseConflicts = new Map<string, VaultEntry>();
  for (const entry of base?.entries ?? []) {
    if (entry.conflictOf) baseConflicts.set(entry.id, entry);
    else basePrimary.set(entry.id, entry);
  }

  const localPrimary = new Map<string, VaultEntry>();
  const localConflicts = new Map<string, VaultEntry>();
  for (const entry of local.entries) {
    if (entry.conflictOf) localConflicts.set(entry.id, entry);
    else localPrimary.set(entry.id, entry);
  }

  const remotePrimary = new Map<string, VaultEntry>();
  const remoteConflicts = new Map<string, VaultEntry>();
  for (const entry of remote.entries) {
    if (entry.conflictOf) remoteConflicts.set(entry.id, entry);
    else remotePrimary.set(entry.id, entry);
  }

  const allPrimaryIds = new Set([
    ...localPrimary.keys(),
    ...remotePrimary.keys(),
  ]);

  const mergedEntries: VaultEntry[] = [];
  let conflictsCreated = 0;
  let entriesAdded = 0;
  let entriesUpdated = 0;
  let entriesDeleted = 0;

  for (const id of allPrimaryIds) {
    const b = basePrimary.get(id);
    const l = localPrimary.get(id);
    const r = remotePrimary.get(id);

    if (l && !r) {
      mergedEntries.push(l);
      continue;
    }

    if (!l && r) {
      mergedEntries.push(r);
      entriesAdded += 1;
      continue;
    }

    if (!l || !r) continue;

    if (!b) {
      if (areEntriesContentEqual(l, r)) {
        const [newer, older] = pickNewerEntry(l, r);
        mergedEntries.push(finalizeMergedPrimary(newer, older));
      } else if (Boolean(l.deletedAt) !== Boolean(r.deletedAt)) {
        const live = l.deletedAt ? r : l;
        const deleted = l.deletedAt ? l : r;
        mergedEntries.push(finalizeMergedPrimary(live, deleted));
        mergedEntries.push(createConflictCopy(deleted, live.id, 'edit-vs-delete', nowIso));
        conflictsCreated += 1;
      } else {
        const [primary, secondary] = pickNewerEntry(l, r);
        mergedEntries.push(finalizeMergedPrimary(primary, secondary));
        mergedEntries.push(createConflictCopy(secondary, primary.id, 'concurrent-edit', nowIso));
        conflictsCreated += 1;
      }
      continue;
    }

    const localChanged = !areEntriesContentEqual(b, l);
    const remoteChanged = !areEntriesContentEqual(b, r);

    if (!localChanged && !remoteChanged) {
      const [newer, older] = pickNewerEntry(l, r);
      mergedEntries.push(finalizeMergedPrimary(newer, older));
    } else if (localChanged && !remoteChanged) {
      mergedEntries.push(finalizeMergedPrimary(l, r));
      if (l.deletedAt && !b.deletedAt) entriesDeleted += 1;
      else entriesUpdated += 1;
    } else if (!localChanged && remoteChanged) {
      mergedEntries.push(finalizeMergedPrimary(r, l));
      if (r.deletedAt && !b.deletedAt) entriesDeleted += 1;
      else entriesUpdated += 1;
    } else if (areEntriesContentEqual(l, r)) {
      const [newer, older] = pickNewerEntry(l, r);
      mergedEntries.push(finalizeMergedPrimary(newer, older));
    } else if (Boolean(l.deletedAt) !== Boolean(r.deletedAt)) {
      const live = l.deletedAt ? r : l;
      const deleted = l.deletedAt ? l : r;
      mergedEntries.push(finalizeMergedPrimary(live, deleted));
      mergedEntries.push(createConflictCopy(deleted, live.id, 'edit-vs-delete', nowIso));
      conflictsCreated += 1;
    } else {
      const [primary, secondary] = pickNewerEntry(l, r);
      mergedEntries.push(finalizeMergedPrimary(primary, secondary));
      mergedEntries.push(createConflictCopy(secondary, primary.id, 'concurrent-edit', nowIso));
      conflictsCreated += 1;
    }
  }

  // Merge existing conflict copies by id so resolved tombstones propagate reliably
  const allConflictIds = new Set([...localConflicts.keys(), ...remoteConflicts.keys()]);
  for (const id of allConflictIds) {
    const b = baseConflicts.get(id);
    const l = localConflicts.get(id);
    const r = remoteConflicts.get(id);

    if (l && !r) {
      mergedEntries.push(l);
    } else if (!l && r) {
      mergedEntries.push(r);
    } else if (l && r) {
      if (Boolean(l.deletedAt) !== Boolean(r.deletedAt)) {
        // Resolution (soft-delete) on one device resolves the conflict copy across sync
        mergedEntries.push(l.deletedAt ? l : r);
      } else if (b && !areEntriesContentEqual(b, r) && areEntriesContentEqual(b, l)) {
        mergedEntries.push(r);
      } else {
        mergedEntries.push(l.updatedAt >= r.updatedAt ? l : r);
      }
    }
  }

  const mergedFolders = mergeFolders(base?.folders ?? [], local.folders, remote.folders);
  const settings = local.updatedAt >= remote.updatedAt ? local.settings : remote.settings;

  return {
    merged: {
      entries: mergedEntries,
      folders: mergedFolders,
      settings: structuredClone(settings),
      updatedAt: nowIso,
    },
    conflictsCreated,
    entriesAdded,
    entriesUpdated,
    entriesDeleted,
  };
}

export function resolveConflictKeepMain(
  vault: VaultData,
  conflictCopyId: string,
  nowIso: string = new Date().toISOString()
): VaultData {
  return {
    ...vault,
    entries: vault.entries.map((entry) =>
      entry.id === conflictCopyId
        ? {
            ...entry,
            deletedAt: nowIso,
            updatedAt: nowIso,
            revision: entry.revision + 1,
          }
        : entry
    ),
    updatedAt: nowIso,
  };
}

export function resolveConflictUseCopy(
  vault: VaultData,
  conflictCopyId: string,
  nowIso: string = new Date().toISOString()
): VaultData {
  const copy = vault.entries.find((e) => e.id === conflictCopyId);
  if (!copy) return vault;

  const primaryId = copy.conflictOf;
  const primary = primaryId ? vault.entries.find((e) => e.id === primaryId) : undefined;

  // If original primary entry is missing, promote the copy directly
  if (!primary) {
    return {
      ...vault,
      entries: vault.entries.map((entry) =>
        entry.id === conflictCopyId
          ? {
              ...entry,
              conflictOf: null,
              conflictReason: null,
              conflictDetectedAt: null,
              deletedAt: null,
              updatedAt: nowIso,
              revision: entry.revision + 1,
            }
          : entry
      ),
      updatedAt: nowIso,
    };
  }

  const updatedEntries = vault.entries.map((entry): VaultEntry => {
    if (entry.id === conflictCopyId) {
      return {
        ...entry,
        deletedAt: nowIso,
        updatedAt: nowIso,
        revision: entry.revision + 1,
      };
    }

    if (entry.id === primary.id) {
      if (entry.type === 'login' && copy.type === 'login') {
        const extraHistory: PasswordHistoryItem[] =
          entry.password && entry.password !== copy.password
            ? [{ password: entry.password, changedAt: nowIso }]
            : [];
        const promoted: LoginEntry = {
          ...entry,
          title: copy.title,
          favorite: copy.favorite,
          folderId: copy.folderId,
          tags: [...copy.tags],
          username: copy.username,
          password: copy.password,
          urls: [...copy.urls],
          notes: copy.notes,
          passwordHistory: mergePasswordHistory(
            extraHistory,
            mergePasswordHistory(entry.passwordHistory, copy.passwordHistory)
          ),
          deletedAt: null,
          updatedAt: nowIso,
          revision: Math.max(entry.revision, copy.revision) + 1,
        };
        return promoted;
      }

      if (entry.type === 'note' && copy.type === 'note') {
        return {
          ...entry,
          title: copy.title,
          favorite: copy.favorite,
          folderId: copy.folderId,
          tags: [...copy.tags],
          content: copy.content,
          deletedAt: null,
          updatedAt: nowIso,
          revision: Math.max(entry.revision, copy.revision) + 1,
        };
      }
    }

    return entry;
  });

  return {
    ...vault,
    entries: updatedEntries,
    updatedAt: nowIso,
  };
}

export function resolveConflictKeepBoth(
  vault: VaultData,
  conflictCopyId: string,
  nowIso: string = new Date().toISOString()
): VaultData {
  return {
    ...vault,
    entries: vault.entries.map((entry) =>
      entry.id === conflictCopyId
        ? {
            ...entry,
            title: entry.title.endsWith('(Conflict Copy)')
              ? entry.title
              : `${entry.title} (Conflict Copy)`,
            conflictOf: null,
            conflictReason: null,
            conflictDetectedAt: null,
            deletedAt: null,
            updatedAt: nowIso,
            revision: entry.revision + 1,
          }
        : entry
    ),
    updatedAt: nowIso,
  };
}
