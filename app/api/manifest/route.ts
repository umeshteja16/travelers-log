import { NextResponse } from 'next/server';
import { getManifest } from '@/lib/blob';

export async function GET() {
  const manifest = await getManifest();
  return NextResponse.json(manifest);
}
