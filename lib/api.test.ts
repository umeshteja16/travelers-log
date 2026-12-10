import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './api';

describe('api client', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('normalizes conflict responses', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'changed', current: { revision: 2 } }), { status: 409, headers: { 'content-type': 'application/json' } })));
    await expect(api('/notes', {}, 0)).rejects.toMatchObject({ status: 409, kind: 'conflict', message: 'changed' } satisfies Partial<ApiError>);
  });
  it('retries network failures', async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    vi.stubGlobal('fetch', fetcher);
    await expect(api<{ ok: boolean }>('/notes', {}, 1)).resolves.toEqual({ ok: true });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
