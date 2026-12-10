import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as blob from '@vercel/blob';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { POST as restore } from '@/app/api/restore/route';
import path from 'node:path';
import { POST as createNote } from '@/app/api/notes/route';
import { GET as readNote, PATCH } from '@/app/api/notes/[id]/route';
import { POST as uploadPdf } from '@/app/api/pdfs/route';
import { normalizeEntry, getManifest, getNoteBody, getBlobStream } from './blob';

vi.mock('@vercel/blob', async (original) => ({ ...await original<typeof blob>(), get: vi.fn(), put: vi.fn(), del: vi.fn() }));

describe('normalizeEntry', () => {
  it('upgrades a legacy manifest entry without losing identity', () => {
    const entry = normalizeEntry({ id: '1', title: 'Old', type: 'md', pathname: 'notes/1.md', updated: 42 });
    expect(entry).toMatchObject({ id: '1', created: 42, revision: 1, tags: [], favorite: false, archivedAt: null, deletedAt: null });
  });
});

describe('local journal storage', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'journal-test-'));
    vi.stubEnv('STORAGE_DRIVER', 'local');
    vi.stubEnv('LOCAL_STORAGE_DIR', dir);
  });
  afterEach(async () => { vi.unstubAllEnvs(); await rm(dir, { recursive: true, force: true }); });

  it('opens a new library only for a missing manifest', async () => {
    expect(await getManifest()).toEqual([]);
    await writeFile(path.join(dir, 'manifest.json'), '{');
    await expect(getManifest()).rejects.toThrow();
  });

  it('leaves storage untouched after an unreadable manifest', async () => {
    const manifest = path.join(dir, 'manifest.json');
    await writeFile(manifest, '[null]');
    await expect(getManifest()).rejects.toThrow();
    await expect(createNote(new Request('http://localhost/api/notes', { method: 'POST', body: '{}' }))).rejects.toThrow();
    expect(await readdir(dir)).toEqual(['manifest.json']);
    expect(await readFile(manifest, 'utf8')).toBe('[null]');
  });

  it('previews without writing, preserves metadata and skips repeat restores, including conflicts', async () => {
    const entry = { id: 'original', title: 'Day one', type: 'md', tags: ['trip'], favorite: true, archivedAt: 123 };
    async function send(mode: string, body: string) {
      const digest = createHash('sha256').update(body).digest('hex');
      const response = await restore(new Request('http://localhost/api/restore', { method: 'POST', body: JSON.stringify({ mode, entry, digest, body }) }));
      return response.json();
    }
    expect(await send('preview', '[[Place]]')).toMatchObject({ action: 'add' });
    expect(await getManifest()).toHaveLength(0);
    expect(await send('restore', '[[Place]]')).toMatchObject({ id: entry.id, action: 'add' });
    expect(await send('restore', '[[Place]]')).toMatchObject({ action: 'skip' });
    expect(await send('preview', 'Other version')).toMatchObject({ action: 'copy' });
    const copy = await send('restore', 'Other version');
    expect(await send('restore', 'Other version')).toMatchObject({ id: copy.id, action: 'skip' });
    const manifest = await getManifest();
    expect(manifest).toHaveLength(2);
    expect(manifest[1]).toMatchObject(entry);
    expect(await getNoteBody(manifest[1].pathname)).toBe('[[Place]]');
    expect(await getNoteBody(manifest[0].pathname)).toBe('Other version');
  });

  it('verifies restored PDF bytes before publishing and preserves trash state', async () => {
    const entry = { id: 'pdf-original', title: 'Ticket', type: 'pdf', deletedAt: 50 };
    const body = '%PDF-test';
    const digest = createHash('sha256').update(body).digest('hex');
    async function send(bytes: string) {
      const form = new FormData();
      form.append('request', JSON.stringify({ mode: 'restore', entry, digest }));
      form.append('file', new File([bytes], 'ticket.pdf', { type: 'application/pdf' }));
      return restore(new Request('http://localhost/api/restore', { method: 'POST', body: form }));
    }
    expect((await send('damaged')).status).toBe(400);
    expect(await getManifest()).toHaveLength(0);
    expect(await (await send(body)).json()).toMatchObject({ action: 'add' });
    expect(await (await send(body)).json()).toMatchObject({ action: 'skip' });
    const [pdf] = await getManifest();
    expect(pdf).toMatchObject(entry);
    expect(await new Response((await getBlobStream(pdf.pathname))?.stream).text()).toBe(body);
  });

  it('reopens a saved Markdown note and PDF by their manifest paths', async () => {
    await createNote(new Request('http://localhost/api/notes', { method: 'POST', body: JSON.stringify({ body: 'journal' }) }));
    const form = new FormData();
    form.append('file', new File(['%PDF-test'], 'travel.pdf', { type: 'application/pdf' }));
    await uploadPdf(new Request('http://localhost/api/pdfs', { method: 'POST', body: form }));
    const [pdf, note] = await getManifest();
    expect(await getNoteBody(note.pathname)).toBe('journal');
    expect(pdf.pathname).toBe('files/' + pdf.id + '.pdf');
    expect(await new Response((await getBlobStream(pdf.pathname))?.stream).text()).toBe('%PDF-test');
  });
});

describe('private Blob manifests', () => {
  afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });
  it('creates a blank note with an explicit zero-byte upload', async () => {
    vi.stubEnv('STORAGE_DRIVER', 'blob');
    vi.mocked(blob.get).mockResolvedValueOnce(null);
    const result = { pathname: 'notes/blank.md', url: '', downloadUrl: '', contentType: 'text/markdown', contentDisposition: '', etag: '' };
    const write = vi.mocked(blob.put).mockImplementationOnce(async pathname => ({ ...result, pathname })).mockResolvedValueOnce({ ...result, pathname: 'manifest.json' });
    const response = await createNote(new Request('http://localhost/api/notes', { method: 'POST', body: JSON.stringify({ body: '' }) }));
    expect(response.status).toBe(201);
    const entry = await response.json();
    expect(write).toHaveBeenCalledWith(entry.pathname, Buffer.alloc(0), expect.objectContaining({ access: 'private' }));
  });
  it('accepts a confirmed miss and propagates service failures before creating any objects', async () => {
    vi.stubEnv('STORAGE_DRIVER', 'blob');
    const read = vi.mocked(blob.get).mockResolvedValueOnce(null);
    const write = vi.mocked(blob.put);
    expect(await getManifest()).toEqual([]);
    read.mockRejectedValue(new Error('Storage unavailable'));
    await expect(getManifest()).rejects.toThrow('Storage unavailable');
    await expect(createNote(new Request('http://localhost/api/notes', { method: 'POST', body: '{}' }))).rejects.toThrow('Storage unavailable');
    expect(write).not.toHaveBeenCalled();
  });
  it('publishes simultaneous creates even when both see a missing manifest', async () => {
    fakeBlobStore();
    const responses = await Promise.all([create('first'), create('second')]);
    expect(responses.map(response => response.status)).toEqual([201, 201]);
    const manifest = await getManifest();
    expect((await Promise.all(manifest.map(entry => getNoteBody(entry.pathname)))).sort()).toEqual(['first', 'second']);
  });

  it('preserves concurrent and stale offline edits as conflict copies', async () => {
    fakeBlobStore();
    const entry = await (await create('original')).json();
    const responses = await Promise.all([edit(entry.id, 'device one'), edit(entry.id, 'device two')]);
    expect(responses.map(response => response.status).sort()).toEqual([200, 409]);
    expect((await edit(entry.id, 'older offline copy')).status).toBe(409);
    expect((await Promise.all((await getManifest()).map(note => getNoteBody(note.pathname)))).sort()).toEqual(['device one', 'device two', 'older offline copy']);
  });

  it('keeps the published body readable when a manifest write fails', async () => {
    const failManifest = fakeBlobStore();
    const entry = await (await create('previous')).json();
    failManifest();
    await expect(edit(entry.id, 'unpublished')).rejects.toThrow('Storage unavailable');
    const response = await readNote(new Request('http://localhost'), { params: Promise.resolve({ id: entry.id }) });
    expect(await response.json()).toMatchObject({ body: 'previous', revision: 1 });
  });

  it('reads a strong ETag for a manifest large enough to be compressed', async () => {
    fakeBlobStore();
    const entry = await (await create('original')).json();
    for (let index = 0; index < 5; index++) await create('another note');
    expect((await edit(entry.id, 'saved')).status).toBe(200);
  });

  function create(body: string) {
    return createNote(new Request('http://localhost/api/notes', { method: 'POST', body: JSON.stringify({ body }) }));
  }

  function edit(id: string, body: string) {
    return PATCH(new Request('http://localhost/api/notes/' + id, { method: 'PATCH', body: JSON.stringify({ body, baseRevision: 1 }) }), { params: Promise.resolve({ id }) });
  }

  function fakeBlobStore() {
    vi.stubEnv('STORAGE_DRIVER', 'blob');
    const objects = new Map<string, { bytes: Uint8Array<ArrayBuffer>; blob: blob.PutBlobResult }>();
    let version = 0;
    let unavailable = false;
    vi.mocked(blob.get).mockImplementation(async (pathname, options) => {
      const object = objects.get(pathname);
      if (!object) return null;
      const headers = new Headers(options.headers);
      const compressed = pathname === 'manifest.json' && object.bytes.length > 1024 && headers.get('accept-encoding') !== 'identity';
      const etag = compressed ? `W/${object.blob.etag}` : object.blob.etag;
      return { statusCode: 200, stream: new Blob([object.bytes]).stream(), headers: new Headers(), blob: { ...object.blob, etag, pathname, size: object.bytes.length, uploadedAt: new Date(), cacheControl: '' } };
    });
    vi.mocked(blob.put).mockImplementation(async (pathname, body, options) => {
      const current = objects.get(pathname);
      if (pathname === 'manifest.json' && unavailable) throw new Error('Storage unavailable');
      if (options.ifMatch && options.ifMatch !== current?.blob.etag) throw new blob.BlobPreconditionFailedError();
      if (current && !options.allowOverwrite) throw new Error('Blob exists');
      const result = { pathname, url: '', downloadUrl: '', contentType: options.contentType ?? '', contentDisposition: '', etag: `"${++version}"` };
      objects.set(pathname, { bytes: Uint8Array.from(body as Buffer), blob: result });
      return result;
    });
    return () => { unavailable = true; };
  }

});
