'use client';

import { useEffect, useState } from 'react';
import type { JSZipObject } from 'jszip';
import type { ManifestEntry } from '@/lib/blob';
import { backupFilename, validBackupEntry, type RestoreAction } from '@/lib/backup';
import { api, json } from '@/lib/api';
import JournalDialog from './JournalDialog';

type Item = { entry: ManifestEntry; file: JSZipObject; digest: string; action: RestoreAction; pathname?: string };
const labels = { add: 'Add', copy: 'Keep both', skip: 'Already here' };

export default function RestoreDialog({ archive, local, onClose, onFinish }: {
  archive: File; local: boolean; onClose: () => void; onFinish: () => Promise<unknown>;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [phase, setPhase] = useState<'preview' | 'ready' | 'saving' | 'done'>('preview');
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    async function preview() {
      setError('');
      setProgress('Opening backup…');
      const JSZip = (await import('jszip')).default;
      const zip = await JSZip.loadAsync(await archive.arrayBuffer());
      const manifest = zip.file('manifest.json');
      if (!manifest) throw new Error('Choose a ZIP exported from Traveler’s Log. This file has no library manifest.');
      const entries: unknown = JSON.parse(await manifest.async('string'));
      if (!Array.isArray(entries) || !entries.every(validBackupEntry)) throw new Error('The backup manifest contains invalid entries.');
      const next: Item[] = [];
      const ids = new Set<string>();
      const names = new Set<string>();
      for (const entry of entries) {
        if (!current) return;
        setProgress(`Checking entry ${next.length + 1} of ${entries.length}…`);
        const name = backupFilename(entry);
        const file = zip.file(name);
        if (!file || ids.has(entry.id) || names.has(name)) throw new Error(`Could not identify a unique file for “${entry.title}”.`);
        ids.add(entry.id); names.add(name);
        const bytes = await file.async('arraybuffer');
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        const digest = Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('');
        const { action } = await api<{ action: RestoreAction }>('/api/restore', { method: 'POST', ...json({ mode: 'preview', entry, digest }) });
        next.push({ entry, file, digest, action });
      }
      if (current) { setItems(next); setPhase('ready'); }
    }
    preview().catch(err => { if (current) setError(err.message || 'Could not open this backup.'); });
    return () => { current = false; };
  }, [archive, attempt]);

  async function restore() {
    setPhase('saving'); setError('');
    let added = 0;
    let copies = 0;
    try {
      for (const [index, item] of items.entries()) {
        setProgress(`Restoring ${index + 1} of ${items.length}…`);
        const request = { mode: 'restore', entry: item.entry, digest: item.digest };
        // Recheck each preview against the live manifest before sending its contents.
        const check = await api<{ action: RestoreAction }>('/api/restore', { method: 'POST', ...json({ ...request, mode: 'preview' }) });
        if (check.action === 'skip') continue;
        let init: RequestInit;
        const bytes = await item.file.async('arraybuffer');
        if (item.entry.type === 'md') {
          init = json({ ...request, body: new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes) });
        } else if (local) {
          const form = new FormData();
          form.append('request', JSON.stringify(request));
          form.append('file', new Blob([bytes], { type: 'application/pdf' }), 'restore.pdf');
          init = { body: form };
        } else {
          if (!item.pathname) {
            const { upload } = await import('@vercel/blob/client');
            const uploaded = await upload(`files/restore-${crypto.randomUUID()}.pdf`, new Blob([bytes], { type: 'application/pdf' }), { access: 'private', handleUploadUrl: '/api/upload' });
            item.pathname = uploaded.pathname;
          }
          init = json({ ...request, pathname: item.pathname });
        }
        const { action } = await api<{ action: RestoreAction }>('/api/restore', { ...init, method: 'POST' });
        if (action === 'add') added++;
        if (action === 'copy') copies++;
      }
      await onFinish();
      setProgress(`${added} added · ${copies} restored as copies · ${items.length - added - copies} already here`);
      setPhase('done');
    } catch (err) {
      await onFinish().catch(() => {});
      setError((err instanceof Error ? err.message : 'Restore interrupted.') + ' Retry to continue. Completed entries will be skipped.');
      setPhase('ready');
    }
  }

  const changes = items.filter(item => item.action !== 'skip').length;
  return <JournalDialog title={phase === 'done' ? 'Restore complete' : 'Restore library'} busy={phase === 'saving'} onClose={onClose}>
    <div className="restore-content">
      <p className="restore-filename">{archive.name}</p>
      {error && <p role="alert" className="restore-error">{error}</p>}
      {phase === 'ready' ? <>
        <p>{!items.length ? 'This backup is empty.' : changes ? 'Review the entries below. Changed versions will be saved as separate copies.' : 'Every entry in this backup is already in your library.'}</p>
        {!!items.length && <ul className="restore-list">{items.map(({ entry, action }) => <li key={entry.id}><span><small>{entry.type === 'md' ? 'Note' : 'PDF'}</small>{entry.title}</span><strong>{labels[action]}</strong></li>)}</ul>}
        <button className="btn btn-primary" onClick={changes ? restore : onClose}>{changes ? `Restore ${changes} ${changes === 1 ? 'entry' : 'entries'}` : 'Done'}</button>
      </> : <p role="status">{error ? '' : progress}</p>}
      {error && phase === 'preview' && <button className="btn btn-secondary" onClick={() => setAttempt(v => v + 1)}>Retry preview</button>}
      {phase === 'done' && <button className="btn btn-primary" onClick={onClose}>Done</button>}
    </div>
  </JournalDialog>;
}

