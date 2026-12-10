import { NextResponse } from 'next/server';
import { mutateManifest, localStorageEnabled, putPdf, type ManifestEntry } from '@/lib/blob';

export async function POST(req: Request) {
  const local = localStorageEnabled();
  const form = local ? await req.formData().catch(() => null) : null;
  const file = form?.get('file');
  if (local && (!(file instanceof File) || file.type !== 'application/pdf')) {
    return NextResponse.json({ error: 'Choose a PDF file' }, { status: 400 });
  }
  const input = file instanceof File ? { title: file.name, size: file.size } : await req.json().catch(() => ({}));
  if (!local && (typeof input?.pathname !== 'string' || !input.pathname.startsWith('files/'))) return NextResponse.json({ error: 'Invalid PDF path' }, { status: 400 });
  const id = crypto.randomUUID();
  let candidate: Promise<ManifestEntry> | undefined;
  return mutateManifest(async (manifest, publish) => {
    const entry = await (candidate ??= prepare());
    manifest.unshift(entry);
    await publish(manifest);
    return NextResponse.json(entry, { status: 201 });
  });

  async function prepare(): Promise<ManifestEntry> {
    const pathname = file instanceof File ? (await putPdf(id, new Uint8Array(await file.arrayBuffer()))).pathname : input.pathname;
    const now = Date.now();
    return {
      id, title: typeof input.title === 'string' && input.title.trim() ? input.title.trim() : pathname.split('/').pop() || 'Untitled.pdf',
      type: 'pdf', pathname, updated: now, created: now, revision: 1, tags: [], favorite: false, pinned: false, archivedAt: null, deletedAt: null,
      ...(typeof input.size === 'number' ? { size: input.size } : {}),
    };
  }
}
