export type ApiErrorKind = 'unauthorized' | 'not-found' | 'conflict' | 'network' | 'server';

export class ApiError extends Error {
  constructor(message: string, public status: number, public kind: ApiErrorKind, public details?: unknown) {
    super(message);
    this.name = 'ApiError';
  }
}

function kindFor(status: number): ApiErrorKind {
  if (status === 401) return 'unauthorized';
  if (status === 404) return 'not-found';
  if (status === 409) return 'conflict';
  return 'server';
}

export async function api<T>(url: string, init: RequestInit = {}, retries = 1): Promise<T> {
  let last: unknown;
  const retryLimit = !init.method || init.method.toUpperCase() === 'GET' ? retries : 0;
  for (let attempt = 0; attempt <= retryLimit; attempt += 1) {
    try {
      const response = await fetch(url, { cache: 'no-store', ...init });
      const payload = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 401 && typeof window !== 'undefined') window.dispatchEvent(new Event('auth:unauthorized'));
        throw new ApiError(payload?.error || `Request failed (${response.status})`, response.status, kindFor(response.status), payload);
      }
      return payload as T;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      last = error;
      if (attempt < retryLimit) await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
    }
  }
  throw new ApiError(last instanceof Error ? last.message : 'Network unavailable', 0, 'network', last);
}

export const json = (value: unknown): RequestInit => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(value),
});
