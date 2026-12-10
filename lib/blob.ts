import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { BlobPreconditionFailedError, put, del, get, type PutCommandOptions } from '@vercel/blob';
import { withManifestLock } from './server-queue';

export type NoteType = 'md' | 'pdf';

export interface ManifestEntry {
  id: string;
  title: string;
  type: NoteType;
  pathname: string;
  updated: number;
  created: number;
  revision: number;
  tags: string[];
  favorite: boolean;
  pinned: boolean;
  archivedAt: number | null;
  deletedAt: number | null;
  size?: number;
}

export type ManifestInput = Partial<ManifestEntry> & Pick<ManifestEntry, 'id' | 'title' | 'type' | 'pathname' | 'updated'>;
const MANIFEST_PATH = 'manifest.json';

export function normalizeEntry(entry: ManifestInput): ManifestEntry {
  const updated = Number.isFinite(entry.updated) ? entry.updated : Date.now();
  return {
    id: entry.id,
    title: entry.title || 'Untitled',
    type: entry.type === 'pdf' ? 'pdf' : 'md',
    pathname: entry.pathname,
    updated,
    created: Number.isFinite(entry.created) ? entry.created! : updated,
    revision: Number.isInteger(entry.revision) && entry.revision! > 0 ? entry.revision! : 1,
    tags: Array.isArray(entry.tags) ? [...new Set(entry.tags.filter((tag): tag is string => typeof tag === 'string' && !!tag.trim()).map((tag) => tag.trim()))] : [],
    favorite: entry.favorite === true,
    pinned: entry.pinned === true,
    archivedAt: typeof entry.archivedAt === 'number' ? entry.archivedAt : null,
    deletedAt: typeof entry.deletedAt === 'number' ? entry.deletedAt : null,
    ...(typeof entry.size === 'number' ? { size: entry.size } : {}),
  };
}

export function localStorageEnabled() { return process.env.STORAGE_DRIVER === 'local'; }

function localPath(pathname: string) {
  if (!/^(manifest\.json|notes\/[\w-]+\.md|files\/[\w-]+\.pdf)$/.test(pathname)) throw new Error('Invalid storage path');
  return path.resolve(process.env.LOCAL_STORAGE_DIR || '.travelers-log', pathname);
}

async function writeObject(pathname: string, body: string | Uint8Array, contentType: string, options: Pick<PutCommandOptions, 'allowOverwrite' | 'ifMatch'> = {}) {
  if (!localStorageEnabled()) {
    // The Blob SDK treats an empty string as a missing body. A zero-byte buffer is valid.
    return put(pathname, Buffer.from(body), { access: 'private', contentType, addRandomSuffix: false, allowOverwrite: true, ...options });
  }
  const target = localPath(pathname);
  await mkdir(path.dirname(target), { recursive: true });
  const temp = target + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, body, { flag: 'wx', mode: 0o600 });
    await rename(temp, target);
  } finally { await rm(temp, { force: true }); }
  return { pathname };
}

export async function getBlobStream(pathname: string) {
  if (localStorageEnabled()) {
    try {
      const bytes = await readFile(/* turbopackIgnore: true */ localPath(pathname));
      return { stream: new Blob([new Uint8Array(bytes)]).stream(), size: bytes.length, etag: undefined, contentType: pathname.endsWith('.pdf') ? 'application/pdf' : 'text/plain' };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }
  // Compressed responses carry weak ETags that cannot be used for conditional writes.
  const headers = pathname === MANIFEST_PATH ? { 'accept-encoding': 'identity' } : undefined;
  const result = await get(pathname, { access: 'private', useCache: false, headers });
  if (!result) return null;
  if (result.statusCode !== 200) throw new Error('Storage read failed');
  return { stream: result.stream, contentType: result.blob.contentType, size: result.blob.size, etag: result.blob.etag };
}

async function readManifest(): Promise<{ entries: ManifestEntry[]; etag?: string }> {
  const result = await getBlobStream(MANIFEST_PATH);
  if (!result) return { entries: [] };
  if (!localStorageEnabled() && (!result.etag || result.etag.startsWith('W/'))) {
    throw new Error('Manifest requires a strong ETag');
  }
  const data: unknown = await new Response(result.stream).json();
  if (!Array.isArray(data) || !data.every(item => item && typeof item.id === 'string' &&
    typeof item.title === 'string' && typeof item.pathname === 'string' && ['md', 'pdf'].includes(item.type))) {
    throw new Error('Manifest is malformed');
  }
  return { entries: data.map(normalizeEntry), etag: result.etag };
}

export async function getManifest() { return (await readManifest()).entries; }

export function mutateManifest<T>(operation: (entries: ManifestEntry[], publish: (entries: ManifestEntry[]) => Promise<void>) => Promise<T>) {
  async function run() {
    for (let attempt = 0; ; attempt++) {
      const { entries, etag } = await readManifest();
      let contended = false;
      try {
        return await operation(entries, async (next) => {
          try {
            await writeObject(MANIFEST_PATH, JSON.stringify(next.map(normalizeEntry)), 'application/json',
              etag ? { ifMatch: etag } : { allowOverwrite: false });
          } catch (error) {
            contended = !localStorageEnabled() && (
              error instanceof BlobPreconditionFailedError ||
              (!etag && !!(await getBlobStream(MANIFEST_PATH).catch(() => null)))
            );
            throw error;
          }
        });
      } catch (error) {
        if (!contended || attempt >= 3) throw error;
      }
    }
  }
  return localStorageEnabled() ? withManifestLock(run) : run();
}

export function putNoteBody(id: string, body: string) {
  return writeObject(`notes/${id}-${randomUUID()}.md`, body, 'text/markdown', { allowOverwrite: false });
}
export function putPdf(id: string, bytes: Uint8Array) { return writeObject(`files/${id}.pdf`, bytes, 'application/pdf'); }

export async function getNoteBody(pathname: string) {
  const result = await getBlobStream(pathname);
  if (!result) throw new Error('Note not found');
  return new Response(result.stream).text();
}

export async function deleteBlob(pathname: string) {
  if (localStorageEnabled()) await rm(localPath(pathname), { force: true });
  else await del(pathname);
}
