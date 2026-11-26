// Tiny promise-based key-value store on IndexedDB, used only for planned offline data:
// the cached product catalogue and sales waiting to sync. Falls back to memory when
// IndexedDB is unavailable (private mode, SSR, tests) — callers must not assume persistence.

export type KV = {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  entries<T>(prefix: string): Promise<[string, T][]>;
  persistent: boolean;
};

export function memoryKV(): KV {
  const m = new Map<string, unknown>();
  return {
    persistent: false,
    get: async <T>(k: string) => structuredClone(m.get(k)) as T | undefined,
    set: async (k, v) => void m.set(k, structuredClone(v)),
    del: async (k) => void m.delete(k),
    entries: async <T>(prefix: string) =>
      [...m.entries()]
        .filter(([k]) => k.startsWith(prefix))
        .map(([k, v]) => [k, structuredClone(v) as T]),
  };
}

const DB = "sello-offline";
const STORE = "kv";

function idbKV(): KV {
  let dbp: Promise<IDBDatabase> | undefined;
  const db = () =>
    (dbp ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }));
  const tx = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
    const d = await db();
    return new Promise<T>((resolve, reject) => {
      const t = d.transaction(STORE, mode);
      const r = fn(t.objectStore(STORE));
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  };
  return {
    persistent: true,
    get: <T>(k: string) =>
      tx<T | undefined>("readonly", (s) => s.get(k) as IDBRequest<T | undefined>),
    set: async (k, v) => void (await tx("readwrite", (s) => s.put(v, k))),
    del: async (k) => void (await tx("readwrite", (s) => s.delete(k))),
    entries: async <T>(prefix: string) => {
      const range = IDBKeyRange.bound(prefix, prefix + "￿");
      const [keys, values] = await Promise.all([
        tx<IDBValidKey[]>("readonly", (s) => s.getAllKeys(range)),
        tx<T[]>("readonly", (s) => s.getAll(range) as IDBRequest<T[]>),
      ]);
      return keys.map((k, i) => [String(k), values[i]!] as [string, T]);
    },
  };
}

let shared: KV | undefined;
export function getKV(): KV {
  if (shared) return shared;
  shared = typeof indexedDB !== "undefined" ? idbKV() : memoryKV();
  return shared;
}
