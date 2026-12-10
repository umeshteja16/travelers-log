import type { ManifestEntry } from './blob';

export function backupFilename(entry: ManifestEntry) {
  return entry.title.replace(/[\\/:*?"<>|]/g, '-') + '-' + entry.id.slice(0, 8) + '.' + entry.type;
}

export function validBackupEntry(value: unknown): value is ManifestEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<ManifestEntry>;
  return typeof entry.id === 'string' && /^[\w-]{1,120}$/.test(entry.id) &&
    typeof entry.title === 'string' && !!entry.title.trim() && (entry.type === 'md' || entry.type === 'pdf');
}

export type RestoreAction = 'add' | 'copy' | 'skip';

