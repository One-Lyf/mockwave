/**
 * Device persistence for Basewave tables (ui-1127 part 3, product logic): tables autosave to
 * the device (localStorage) and a reload restores them. Every storage access is wrapped in
 * try/catch. When device storage is unavailable or throws (private mode), the module falls back
 * to memory for the session and reports persistent: false, which the editor surfaces as a
 * "Not Saved on This Device" note.
 *
 * The stored payload is one JSON record under TABLES_STORAGE_KEY: the saved tables plus the id
 * of the table that was open last, so a reload reopens it. Load never throws: corrupt JSON or a
 * corrupt entry is not served, but it is never destroyed: before the first write the raw value is
 * copied to a backup key (never overwritten), entries this build cannot validate are written back
 * verbatim, and a payload from a newer version is refused (memory mode, device left untouched).
 */

import { COLUMN_TYPES, type BasewaveTable, type ColumnType } from '../../engine/src';

export const TABLES_STORAGE_KEY = 'basewave.tables.v1';
const PROBE_KEY = 'basewave.tables.probe';
/** Raw copies of anything this build could not fully parse or validate live under this prefix. */
export const TABLES_BACKUP_PREFIX = 'basewave.tables.backup.';

/** A table as stored on the device: the editor table plus bookkeeping. */
export interface StoredTable {
  id: string;
  name: string;
  updatedAt: string;
  table: BasewaveTable;
}

export interface TableStorage {
  /** False when device storage is unavailable or a write failed; data then lives in memory only. */
  readonly persistent: boolean;
  /** Every saved table, sanitized on load. Never throws. */
  loadAll(): StoredTable[];
  get(id: string): StoredTable | undefined;
  /** The table that was open last, so a reload restores it. */
  getLastOpen(): StoredTable | undefined;
  /** Upsert a table and mark it last open. Returns the stored id and whether the write reached the device. */
  save(table: BasewaveTable, id?: string): { id: string; persistent: boolean };
  /** Delete a saved table from the device. */
  remove(id: string): void;
  /** Set (or clear) which table reopens on reload. The table itself stays saved. */
  setLastOpen(id: string | null): void;
}

export interface TableStorageOptions {
  /** Defaults to the browser's localStorage, or null when even reading the global throws. */
  storage?: Storage | null;
  now?: () => Date;
  newId?: () => string;
}

interface StoragePayload {
  version: 1;
  lastOpenId: string | null;
  tables: StoredTable[];
}

const emptyPayload = (): StoragePayload => ({ version: 1, lastOpenId: null, tables: [] });

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

const isColumnType = (v: unknown): v is ColumnType =>
  typeof v === 'string' && (COLUMN_TYPES as readonly string[]).includes(v);

/** Structural check only (not the contract name rule): a user-typed name like "My Table" must
 *  survive a reload, so any string name is kept. */
function isValidTable(v: unknown): v is BasewaveTable {
  if (!isRecord(v)) return false;
  if (typeof v.name !== 'string') return false;
  if (!Array.isArray(v.columns) || !Array.isArray(v.rows)) return false;
  if (v.idSeq !== undefined && typeof v.idSeq !== 'number') return false;
  for (const col of v.columns) {
    if (!isRecord(col)) return false;
    if (typeof col.id !== 'string' || typeof col.name !== 'string' || !isColumnType(col.type)) return false;
  }
  for (const row of v.rows) {
    if (!isRecord(row)) return false;
  }
  return true;
}

function isStoredTable(v: unknown): v is StoredTable {
  if (!isRecord(v)) return false;
  return (
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.updatedAt === 'string' &&
    isValidTable(v.table)
  );
}

interface ReadResult {
  payload: StoragePayload;
  /** Entries this build cannot validate (or duplicate ids): kept verbatim, written back on save. */
  extras: unknown[];
  /** The raw value was not a clean v1 payload, so it must be backed up before any write. */
  dirty: boolean;
  /** Dirty only because of extras: the top-level shape and version are fine. */
  extrasOnly: boolean;
  /** The raw value is from a newer version: never write over it. */
  refuse: boolean;
}

/** Split a parsed payload into the served view and the entries kept verbatim. A wrong top-level
 *  shape serves empty and is marked dirty; a newer version is refused. */
function sanitizePayload(parsed: unknown): ReadResult {
  const empty = emptyPayload();
  if (isRecord(parsed) && typeof parsed.version === 'number' && parsed.version > 1) {
    return { payload: empty, extras: [], dirty: true, extrasOnly: false, refuse: true };
  }
  if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.tables)) {
    return { payload: empty, extras: [], dirty: true, extrasOnly: false, refuse: false };
  }
  const tables: StoredTable[] = [];
  const extras: unknown[] = [];
  const seen = new Set<string>();
  for (const entry of parsed.tables) {
    if (!isStoredTable(entry) || seen.has(entry.id)) {
      extras.push(entry);
      continue;
    }
    seen.add(entry.id);
    tables.push(entry);
  }
  const lastOpenId =
    typeof parsed.lastOpenId === 'string' && seen.has(parsed.lastOpenId) ? parsed.lastOpenId : null;
  return { payload: { version: 1, lastOpenId, tables }, extras, dirty: extras.length > 0, extrasOnly: true, refuse: false };
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

const defaultNewId = (): string => {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // fall through to the random id below
  }
  return `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
};

/** Open the table storage. `storage` defaults to localStorage; tests pass a fake or null. */
export function openTableStorage(opts: TableStorageOptions = {}): TableStorage {
  const storage = opts.storage === undefined ? safeLocalStorage() : opts.storage;
  const now = opts.now ?? (() => new Date());
  const newId = opts.newId ?? defaultNewId;

  // Probe once: private mode and locked-down iframes throw on setItem.
  let deviceOk = false;
  if (storage) {
    try {
      storage.setItem(PROBE_KEY, '1');
      storage.removeItem(PROBE_KEY);
      deviceOk = true;
    } catch {
      deviceOk = false;
    }
  }

  let extras: unknown[] = [];
  let refuse = false;

  /** Copy the raw value to a fresh backup key. Never overwrites an existing key. */
  const backUp = (raw: string): boolean => {
    if (!storage) return false;
    try {
      const stamp = now().toISOString();
      for (let n = 0; n < 1000; n++) {
        const key = `${TABLES_BACKUP_PREFIX}${stamp}${n === 0 ? '' : `.${n}`}`;
        if (storage.getItem(key) !== null) continue;
        storage.setItem(key, raw);
        return true;
      }
    } catch {
      // fall through: no backup means no write
    }
    return false;
  };

  /** True when the raw value is already preserved: some backup holds exactly this raw value (any dirtiness kind) or,
   *  for extras-only dirtiness, a backup already holds every extras entry verbatim. Our own writes
   *  keep extras verbatim, so a later edit must not add another backup of the same extras. */
  const alreadyBackedUp = (raw: string, extraEntries: unknown[], extrasOnly: boolean): boolean => {
    if (!storage) return false;
    const wanted = extrasOnly ? extraEntries.map((e) => JSON.stringify(e)) : [];
    try {
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key === null || !key.startsWith(TABLES_BACKUP_PREFIX)) continue;
        const value = storage.getItem(key);
        if (value === null) continue;
        if (value === raw) return true;
        if (!extrasOnly) continue;
        try {
          const parsed: unknown = JSON.parse(value);
          if (!isRecord(parsed) || !Array.isArray(parsed.tables)) continue;
          const held = new Set(parsed.tables.map((e) => JSON.stringify(e)));
          if (wanted.every((w) => held.has(w))) return true;
        } catch {
          // an unparsable backup cannot vouch for the extras
        }
      }
    } catch {
      // cannot tell: fall back to writing a backup
    }
    return false;
  };

  const readDevice = (): StoragePayload => {
    if (!storage) return emptyPayload();
    let raw: string | null | undefined;
    try {
      raw = storage.getItem(TABLES_STORAGE_KEY);
    } catch {
      return emptyPayload();
    }
    if (raw === null || raw === undefined) return emptyPayload();
    let result: ReadResult;
    try {
      result = sanitizePayload(JSON.parse(raw));
    } catch {
      result = { payload: emptyPayload(), extras: [], dirty: true, extrasOnly: false, refuse: false };
    }
    extras = result.extras;
    if (result.refuse) {
      refuse = true;
      deviceOk = false;
    }
    if (result.dirty && !alreadyBackedUp(raw, result.extras, result.extrasOnly) && !backUp(raw)) {
      // Cannot protect the original, so never write over it.
      refuse = true;
      deviceOk = false;
    }
    return result.payload;
  };

  let payload = readDevice();

  /** Re-read the device so a write merges with what other tabs saved (the mutation that follows
   *  is applied by id on top of the fresh payload). Memory-only sessions keep their own state. */
  const refresh = (): void => {
    if (!storage || !deviceOk || refuse) return;
    payload = readDevice();
  };

  const writeThrough = (): boolean => {
    if (!storage || !deviceOk || refuse) return false;
    try {
      storage.setItem(TABLES_STORAGE_KEY, JSON.stringify({ ...payload, tables: [...payload.tables, ...extras] }));
      return true;
    } catch {
      // Quota or private mode kicked in mid-session: keep serving from memory.
      deviceOk = false;
      return false;
    }
  };

  const cloneStored = (t: StoredTable | undefined): StoredTable | undefined =>
    t ? structuredClone(t) : undefined;

  return {
    get persistent() {
      return deviceOk;
    },
    loadAll() {
      return payload.tables.map((t) => structuredClone(t));
    },
    get(id) {
      return cloneStored(payload.tables.find((t) => t.id === id));
    },
    getLastOpen() {
      return cloneStored(payload.tables.find((t) => t.id === payload.lastOpenId));
    },
    save(table, id) {
      refresh();
      const tid = id ?? newId();
      const entry: StoredTable = {
        id: tid,
        name: table.name,
        updatedAt: now().toISOString(),
        table: structuredClone(table),
      };
      const at = payload.tables.findIndex((t) => t.id === tid);
      if (at >= 0) payload.tables[at] = entry;
      else payload.tables.push(entry);
      payload.lastOpenId = tid;
      const ok = writeThrough();
      return { id: tid, persistent: ok };
    },
    remove(id) {
      refresh();
      payload.tables = payload.tables.filter((t) => t.id !== id);
      if (payload.lastOpenId === id) {
        payload.lastOpenId = payload.tables.length > 0 ? payload.tables[payload.tables.length - 1].id : null;
      }
      writeThrough();
    },
    setLastOpen(id) {
      refresh();
      payload.lastOpenId = id;
      writeThrough();
    },
  };
}
