import type { Draft } from './autosave';

/**
 * A copy of the unsaved draft in localStorage, so text survives a crash, a closed tab or a failed
 * save. Keys are `projecthub.draft.{userId}.{pageId}.{baseRevision}`: one user never sees another
 * user's draft, and the base revision tells whether the page changed on the server meanwhile.
 */

export interface DraftBackupRecord extends Draft {
  baseRevision: number;
  /** When the draft was written (epoch ms). */
  savedAt: number;
}

export interface DraftBackup {
  read: () => DraftBackupRecord | null;
  write: (draft: Draft, baseRevision: number) => void;
  clear: () => void;
}

function isRecord(value: unknown): value is DraftBackupRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Partial<DraftBackupRecord>;
  return (
    typeof record.title === 'string' &&
    typeof record.content === 'string' &&
    typeof record.baseRevision === 'number' &&
    typeof record.savedAt === 'number'
  );
}

export function createDraftBackup(
  userId: number,
  pageId: number,
  now: () => number = Date.now,
): DraftBackup {
  const prefix = `projecthub.draft.${userId}.${pageId}.`;

  const ownKeys = () => {
    const keys: string[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key?.startsWith(prefix) && /^\d+$/.test(key.slice(prefix.length))) keys.push(key);
    }
    return keys;
  };

  const clear = () => {
    ownKeys().forEach((key) => {
      localStorage.removeItem(key);
    });
  };

  return {
    read: () => {
      let latest: DraftBackupRecord | null = null;
      for (const key of ownKeys()) {
        try {
          const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
          if (isRecord(value) && (!latest || value.baseRevision > latest.baseRevision)) {
            latest = value;
          }
        } catch {
          // A corrupt entry is skipped; the next write replaces it.
        }
      }
      return latest;
    },
    write: (draft, baseRevision) => {
      const record: DraftBackupRecord = { ...draft, baseRevision, savedAt: now() };
      try {
        clear();
        localStorage.setItem(`${prefix}${baseRevision}`, JSON.stringify(record));
      } catch {
        // Storage can be full or disabled; the backup is a safety net, saving still works.
      }
    },
    clear,
  };
}
