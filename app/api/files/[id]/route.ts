import { NextResponse } from 'next/server';
import { getManifest, getBlobStream } from '@/lib/blob';

// Streams a private PDF blob to the client. Sits behind the session middleware,
// so this doubles as the auth check for the embedded PDF viewer.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const manifest = await getManifest();
  const entry = manifest.find((n) => n.id === id);
  if (!entry || entry.type !== 'pdf') return NextResponse.json({ error: 'not found' }, { status: 404 });

  const result = await getBlobStream(entry.pathname);
  if (!result) return NextResponse.json({ error: 'not found' }, { status: 404 });

  return new NextResponse(result.stream, {
    headers: {
      'content-type': result.contentType || 'application/pdf',
      'content-disposition': `inline; filename*=UTF-8''${encodeURIComponent(entry.title).replace(/'/g, '%27')}`,
      ...(result.size ? { 'content-length': String(result.size) } : {}),
    },
  });
}
