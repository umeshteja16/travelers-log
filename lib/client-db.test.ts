import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearPrivateData, closePrivateDatabase, getCachedManifest, getDraft, onOfflineStorageError, putDraft, queuedSyncs, queueSync } from './client-db';

describe('private local storage', () => {
  beforeEach(() => clearPrivateData());
  it('clears drafts on logout cleanup', async () => {
    await putDraft({ id: 'a', title: 'A', body: 'secret', baseRevision: 1, updated: 1 });
    expect(await getDraft('a')).toBeTruthy();
    await clearPrivateData();
    expect(await getDraft('a')).toBeUndefined();
  });
  it('falls back when IndexedDB is unavailable', async () => {
    await closePrivateDatabase();
    const reported = vi.fn();
    const unsubscribe = onOfflineStorageError(reported);
    vi.stubGlobal('indexedDB', undefined);
    try {
      expect(await getCachedManifest()).toBeUndefined();
      expect(reported).toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      unsubscribe();
      await closePrivateDatabase();
    }
  });

  it('keeps only the newest pending edit per note', async () => {
    await queueSync({ noteId: 'a', method: 'PATCH', payload: { title: 'A', body: 'one', baseRevision: 1 }, created: 1 });
    await queueSync({ noteId: 'a', method: 'PATCH', payload: { title: 'A', body: 'two', baseRevision: 1 }, created: 2 });
    expect((await queuedSyncs()).map((item) => item.payload.body)).toEqual(['two']);
  });
});
