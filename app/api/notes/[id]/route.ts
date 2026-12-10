import { NextResponse } from 'next/server';
import { deleteBlob, getManifest, getNoteBody, putNoteBody, mutateManifest, type ManifestEntry } from '@/lib/blob';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const manifest = await getManifest();
  const entry = manifest.find((item) => item.id === id);
  if (!entry) return NextResponse.json({ error: 'Note not found' }, { status: 404 });
  if (entry.type !== 'md') return NextResponse.json({ error: 'Not a Markdown note' }, { status: 400 });
  try { return NextResponse.json({ ...entry, body: await getNoteBody(entry.pathname) }); }
  catch { return NextResponse.json({ error: 'Note body could not be loaded' }, { status: 404 }); }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const input = await req.json().catch(() => ({}));
  return mutateManifest(async (manifest, publish) => {
    const index = manifest.findIndex((item) => item.id === id);
    if (index < 0) return NextResponse.json({ error: 'Note not found' }, { status: 404 });
    const current = manifest[index];
    if (!Number.isInteger(input.baseRevision)) return NextResponse.json({ error: 'baseRevision is required' }, { status: 400 });
    if (input.baseRevision !== current.revision) {
      if (current.type === 'md' && typeof input.body === 'string') {
        const conflictId = crypto.randomUUID();
        const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
        const blob = await putNoteBody(conflictId, input.body);
        const now = Date.now();
        const title = typeof input.title === 'string' && input.title.trim() ? input.title.trim() : current.title;
        const conflict: ManifestEntry = { ...current, id: conflictId, pathname: blob.pathname, title: `${title} — conflict ${stamp}`, created: now, updated: now, revision: 1, deletedAt: null };
        manifest.unshift(conflict);
        await publish(manifest);
        return NextResponse.json({ error: 'Revision conflict; both versions were preserved', current, conflict }, { status: 409 });
      }
      return NextResponse.json({ error: 'Revision conflict', current }, { status: 409 });
    }
    const next: ManifestEntry = { ...current };
    if (typeof input.title === 'string' && input.title.trim()) next.title = input.title.trim();
    if (Array.isArray(input.tags)) next.tags = [...new Set<string>(input.tags.reduce((tags: string[], tag: unknown) => typeof tag === 'string' && tag.trim() ? [...tags, tag.trim()] : tags, []))];
    if (typeof input.favorite === 'boolean') next.favorite = input.favorite;
    if (typeof input.pinned === 'boolean') next.pinned = input.pinned;
    if (input.archived === true) next.archivedAt = Date.now();
    if (input.archived === false) next.archivedAt = null;
    if (input.deleted === true) next.deletedAt = Date.now();
    if (input.deleted === false) next.deletedAt = null;
    if (typeof input.body === 'string') {
      if (next.type !== 'md') return NextResponse.json({ error: 'Not a Markdown note' }, { status: 400 });
      const blob = await putNoteBody(id, input.body);
      next.pathname = blob.pathname;
    }
    next.updated = Date.now();
    next.revision += 1;
    manifest[index] = next;
    await publish(manifest);
    return NextResponse.json(next);
  });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return mutateManifest(async (manifest, publish) => {
    const index = manifest.findIndex((item) => item.id === id);
    if (index < 0) return NextResponse.json({ error: 'Note not found' }, { status: 404 });
    const entry = manifest[index];
    if (!entry.deletedAt) return NextResponse.json({ error: 'Move the item to Trash before deleting it permanently' }, { status: 409 });
    manifest.splice(index, 1);
    await publish(manifest);
    if (!manifest.some(item => item.pathname === entry.pathname)) await deleteBlob(entry.pathname).catch(error => console.error('Deleted entry blob cleanup failed', error));
    return NextResponse.json({ ok: true });
  });
}
