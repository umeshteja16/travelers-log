import { NextResponse } from 'next/server';
import { getManifest, mutateManifest, putNoteBody, type ManifestEntry } from '@/lib/blob';

export async function POST(req: Request) {
  const input = await req.json().catch(() => ({}));
  const title = typeof input.title === 'string' && input.title.trim() ? input.title.trim() : 'Untitled';
  const body = typeof input.body === 'string' ? input.body : `# ${title}\n\n`;
  const tags = Array.isArray(input.tags) ? input.tags.filter((tag: unknown): tag is string => typeof tag === 'string') : [];
  const id = crypto.randomUUID();
  let candidate: Promise<ManifestEntry> | undefined;
  return mutateManifest(async (manifest, publish) => {
    const entry = await (candidate ??= prepare());
    manifest.unshift(entry);
    await publish(manifest);
    return NextResponse.json(entry, { status: 201 });
  });

  async function prepare(): Promise<ManifestEntry> {
    const blob = await putNoteBody(id, body);
    const now = Date.now();
    return { id, title, type: 'md', pathname: blob.pathname, updated: now, created: now, revision: 1, tags, favorite: false, pinned: false, archivedAt: null, deletedAt: null };
  }
}

export async function GET() { return NextResponse.json(await getManifest()); }
