// On-device key-value storage backed by IndexedDB — same privacy story as
// localStorage but with limits in the hundreds of MB instead of ~5MB, so
// whole books can be saved for offline reading.

import { openDB, type IDBPDatabase } from 'idb';

let dbPromise: Promise<IDBPDatabase> | null = null;

function db(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB('narrato', 1, {
      upgrade(d) {
        d.createObjectStore('kv');
      },
    });
  }
  return dbPromise;
}

export async function kvGet<T = unknown>(key: string): Promise<T | undefined> {
  try {
    return await (await db()).get('kv', key);
  } catch {
    return undefined;
  }
}

export async function kvSet(key: string, value: unknown): Promise<boolean> {
  try {
    await (await db()).put('kv', value, key);
    return true;
  } catch {
    return false;
  }
}
