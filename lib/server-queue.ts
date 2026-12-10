const queue = globalThis as typeof globalThis & { journalManifestTail?: Promise<unknown> };

/** Serialize manifest mutations inside a server instance. */
export function withManifestLock<T>(operation: () => Promise<T>): Promise<T> {
  const result = (queue.journalManifestTail ?? Promise.resolve()).then(operation, operation);
  queue.journalManifestTail = result.catch(() => undefined);
  return result;
}
