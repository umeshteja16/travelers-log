import { deleteDB, openDB, type DBSchema } from 'idb';
import type { ManifestEntry } from './blob';

export interface CachedNote { id: string; body: string; revision: number; updated: number; lastOpened: number; offline: boolean; }
export interface Draft { id: string; body: string; title: string; baseRevision: number; updated: number; }
export interface SyncOperation { key?: number; noteId: string; method: 'PATCH'; payload: { title: string; body: string; baseRevision: number }; created: number; }
interface JournalDB extends DBSchema {
  cache: { key: string; value: CachedNote; indexes: { lastOpened: number } };
  drafts: { key: string; value: Draft };
  queue: { key: number; value: SyncOperation; indexes: { noteId: string } };
  preferences: { key: string; value: unknown };
  search: { key: string; value: unknown };
}

const DB_NAME = 'travelers-log-private';
let databasePromise: ReturnType<typeof openDB<JournalDB>> | undefined;
const unavailable = new EventTarget();
export function onOfflineStorageError(listener: () => void) {
  unavailable.addEventListener('unavailable', listener);
  return () => unavailable.removeEventListener('unavailable', listener);
}

const db = () => databasePromise ??= Promise.resolve().then(() => openDB<JournalDB>(DB_NAME, 1, {
  blocking() { void closePrivateDatabase(); },
  terminated() { databasePromise = undefined; },

  upgrade(store) {
    const cache = store.createObjectStore('cache', { keyPath: 'id' });
    cache.createIndex('lastOpened', 'lastOpened');
    store.createObjectStore('drafts', { keyPath: 'id' });
    const queue = store.createObjectStore('queue', { keyPath: 'key', autoIncrement: true });
    queue.createIndex('noteId', 'noteId');
    store.createObjectStore('preferences');
    store.createObjectStore('search');
  },
}));

async function offline<T>(operation: () => Promise<T>, fallback: T): Promise<T> {
  try { return await operation(); }
  catch {
    unavailable.dispatchEvent(new Event('unavailable'));
    return fallback;
  }
}

export async function closePrivateDatabase() {
  const pending = databasePromise;
  databasePromise = undefined;
  (await pending?.catch(() => undefined))?.close();
}

export async function getCachedNote(id: string) { return offline(async () => (await db()).get('cache', id), undefined); }
export async function deleteCachedNote(id: string) { await offline(async () => (await db()).delete('cache', id), undefined); }
export async function cacheNote(value: CachedNote) { return offline(async () => {
  const database = await db();
  await database.put('cache', value);
  const all = await database.getAllFromIndex('cache', 'lastOpened');
  const unpinned = all.filter((note) => !note.offline);
  while (unpinned.length > 20) await database.delete('cache', unpinned.shift()!.id);
  return true;
}, false); }
export async function allDrafts() { return offline(async () => (await db()).getAll('drafts'), []); }
export async function getDraft(id: string) { return offline(async () => (await db()).get('drafts', id), undefined); }
export async function putDraft(value: Draft) { await offline(async () => (await db()).put('drafts', value), undefined); }
export async function deleteDraft(id: string, expected?: Draft) {
  await offline(async () => {
    const transaction = (await db()).transaction(['drafts', 'queue'], 'readwrite');
    const drafts = transaction.objectStore('drafts');
    const draft = await drafts.get(id);
    if (!expected || (draft?.updated === expected.updated && draft.body === expected.body && draft.title === expected.title)) {
      await drafts.delete(id);
    }
    const queue = transaction.objectStore('queue');
    for (const item of await queue.index('noteId').getAll(id)) {
      if (item.key && (!expected || (item.created === expected.updated && item.payload.body === expected.body && item.payload.title === expected.title))) {
        await queue.delete(item.key);
      }
    }
    await transaction.done;
  }, undefined);
}
export async function queueSync(value: SyncOperation) { return offline(async () => {
  const database = await db();
  const transaction = database.transaction('queue', 'readwrite');
  const existing = await transaction.store.index('noteId').getAllKeys(value.noteId);
  await Promise.all(existing.map((key) => transaction.store.delete(key)));
  await transaction.store.add(value);
  await transaction.done;
}, undefined); }
export async function queuedSyncs() { return offline(async () => (await db()).getAll('queue'), []); }
export async function removeSync(key: number) { await offline(async () => (await db()).delete('queue', key), undefined); }
export async function setPreference(key: string, value: unknown) { await offline(async () => (await db()).put('preferences', value, key), undefined); }
export async function getPreference<T>(key: string) { return offline(async () => (await db()).get('preferences', key) as Promise<T | undefined>, undefined); }
export async function cacheManifest(entries: ManifestEntry[]) { await offline(async () => (await db()).put('search', entries, 'manifest'), undefined); }
export async function getCachedManifest() { return offline(async () => (await db()).get('search', 'manifest'), undefined) as Promise<ManifestEntry[] | undefined>; }
let deleting: Promise<void> | undefined;

export async function clearPrivateData() {
  if (typeof indexedDB === 'undefined') return;
  if (deleting) {
    throw new Error('Local cleanup is waiting for another tab. Close other journal tabs and retry sign-out.');
  }

  const appearance = new Map<string, unknown>();
  if (databasePromise) {
    const database = await databasePromise.catch(() => undefined);
    for (const key of ['theme', 'spellcheck', 'editorWidth']) appearance.set(key, await database?.get('preferences', key).catch(() => undefined));
    await closePrivateDatabase();
  }
  let reportBlocked: () => void = () => undefined;
  const blocked = new Promise<never>((_, reject) => {
    reportBlocked = () => reject(new Error('Another tab is blocking local cleanup. Close other journal tabs and retry sign-out.'));
  });
  deleting = deleteDB(DB_NAME, { blocked: reportBlocked }).then(async () => {
    for (const [key, value] of appearance) if (value !== undefined) await setPreference(key, value);
  }).finally(() => { deleting = undefined; });
  await Promise.race([deleting, blocked]);
}
