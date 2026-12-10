import { createHash } from 'node:crypto';
import { getBlobStream, localStorageEnabled, normalizeEntry, putNoteBody, putPdf, mutateManifest, type ManifestEntry } from '@/lib/blob';
import { validBackupEntry, type RestoreAction } from '@/lib/backup';

const hash = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const invalid = (error: string) => Response.json({ error }, { status: 400 });

async function streamDigest(stream: ReadableStream<Uint8Array>) {
  const digest = createHash('sha256');
  const reader = stream.getReader();
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return digest.digest('hex');
      digest.update(chunk.value);
    }
  } finally { reader.releaseLock(); }
}

function metadata(entry: ManifestEntry) {
  return JSON.stringify([entry.title, entry.type, entry.tags.slice().sort(), entry.favorite, entry.pinned, entry.archivedAt, entry.deletedAt]);
}

async function locate(manifest: ManifestEntry[], source: ManifestEntry, digest: string) {
  let id = source.id;
  let title = source.title;
  let action: RestoreAction = 'add';
  for (;;) {
    const existing = manifest.find(item => item.id === id);
    if (!existing) return { id, title, action };
    if (metadata(existing) === metadata({ ...source, title })) {
      const file = await getBlobStream(existing.pathname);
      if (!file) throw new Error('Existing entry could not be read');
      if (await streamDigest(file.stream) === digest) {
        return { id, title, action: 'skip' as const };
      }
    }
    id = hash(JSON.stringify([id, metadata(source), digest]));
    title = source.title + ' (restored copy)';
    action = 'copy';
  }
}

export async function POST(req: Request) {
  const form = req.headers.get('content-type')?.startsWith('multipart/form-data') ? await req.formData() : null;
  const input = await (form ? Promise.resolve().then(() => JSON.parse(String(form.get('request')))) : req.json()).catch(() => null);
  if (!validBackupEntry(input?.entry) || !/^[a-f0-9]{64}$/.test(input.digest) || !['preview', 'restore'].includes(input.mode)) return invalid('Invalid backup entry.');
  const source = normalizeEntry({ ...input.entry, pathname: '' });
  return mutateManifest(async (manifest, publish) => {
    const result = await locate(manifest, source, input.digest);
    if (input.mode === 'preview' || result.action === 'skip') return Response.json(result);
    const { id, title } = result;
    let pathname: string;
    let size: number;
    if (source.type === 'md') {
      if (typeof input.body !== 'string' || hash(input.body) !== input.digest) return invalid('Note contents do not match the preview.');
      pathname = (await putNoteBody(id, input.body)).pathname;
      size = Buffer.byteLength(input.body);
    } else {
      const file = form?.get('file');
      if (localStorageEnabled()) {
        if (!(file instanceof File)) return invalid('PDF missing.');
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (hash(bytes) !== input.digest) return invalid('PDF contents do not match the preview.');
        pathname = (await putPdf(id, bytes)).pathname;
        size = bytes.byteLength;
      } else {
        if (typeof input.pathname !== 'string' || !/^files\/restore-[a-f0-9-]{36}\.pdf$/.test(input.pathname)) return invalid('Invalid PDF upload.');
        const blob = await getBlobStream(input.pathname);
        if (!blob || await streamDigest(blob.stream) !== input.digest) return invalid('PDF contents do not match the preview.');
        pathname = input.pathname;
        size = blob.size;
      }
    }
    await publish([{ ...source, id, title, pathname, size }, ...manifest]);
    return Response.json(result);
  });
}

