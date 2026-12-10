// Edge-compatible: uses Web Crypto only (no Node Buffer), so this also runs in middleware.

const encoder = new TextEncoder();
const COOKIE_NAME = 'tl_session';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

function toHex(buf: ArrayBuffer) {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// Cached across warm invocations of the same isolate (middleware runs on
// nearly every request, so re-deriving this key each time is pure waste).
let cachedKeyPromise: Promise<CryptoKey> | null = null;

function getKey(): Promise<CryptoKey> {
  if (!cachedKeyPromise) {
    const secret = process.env.AUTH_SECRET || process.env.AUTH_PASSWORD || '';
    cachedKeyPromise = crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
  }
  return cachedKeyPromise;
}

async function hmac(data: string): Promise<string> {
  const key = await getKey();
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(data));
  return toHex(sig);
}

export function verifyCredentials(username: unknown, password: unknown): boolean {
  const expectedUser = process.env.AUTH_USERNAME;
  const expectedPass = process.env.AUTH_PASSWORD;
  if (!expectedUser || !expectedPass) return false;
  return typeof username === 'string' && typeof password === 'string' && username === expectedUser && password === expectedPass;
}

export async function createSessionToken(): Promise<string> {
  const expiry = Date.now() + MAX_AGE_SECONDS * 1000;
  const sig = await hmac(`session.${expiry}`);
  return `${expiry}.${sig}`;
}

export async function verifySessionToken(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const [expiryStr, sig] = token.split('.');
  const expiry = Number(expiryStr);
  if (!expiry || !sig || Date.now() > expiry) return false;
  const expected = await hmac(`session.${expiry}`);
  return expected === sig;
}

export { COOKIE_NAME, MAX_AGE_SECONDS };
