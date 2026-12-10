'use client';

import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import JournalCover from './JournalCover';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EditorView } from '@codemirror/view';
import type { EditorPosition } from '@/components/CodeEditor';
import { backupFilename } from '@/lib/backup';
import RestoreDialog from './RestoreDialog';
import JournalDialog from '@/components/JournalDialog';
import { formatSelection } from '@/lib/format-note';
import Sidebar, { type LibrarySort, type LibraryView } from '@/components/Sidebar';
import type { ManifestEntry } from '@/lib/blob';
import { api, ApiError, json } from '@/lib/api';
import { allDrafts, cacheManifest, cacheNote, clearPrivateData, closePrivateDatabase, deleteCachedNote, deleteDraft, getCachedManifest, getCachedNote, getDraft, getPreference, onOfflineStorageError, putDraft, queuedSyncs, queueSync, removeSync, setPreference, type Draft } from '@/lib/client-db';
import { OperationQueue } from '@/lib/operation-queue';
import { headings, localDateKey } from '@/lib/note-utils';
import { currentSearchIds, JournalIndex, rankNotes, type SearchResults } from '@/lib/search';
import { rel } from '@/lib/time';
import { IconBook, IconCalendar, IconClose, IconCommands, IconMore, IconPlus, IconSearch } from '@/components/Icons';

const CodeEditor = dynamic(() => import('@/components/CodeEditor'), { ssr: false, loading: () => <div className="tl-editor-loading">Loading editor…</div> });
const MarkdownView = dynamic(() => import('@/components/MarkdownView'), { ssr: false, loading: () => <div className="tl-editor-loading">Rendering…</div> });
const KnowledgeGraph = dynamic(() => import('@/components/KnowledgeGraph'), { ssr: false, loading: () => <div className="tl-editor-loading">Building graph…</div> });

type SaveState = 'saved' | 'saving' | 'offline' | 'unsaved' | 'failed' | 'loading' | 'conflict';
type EditorMode = 'edit' | 'split' | 'read' | 'focus';
interface NoteResponse extends ManifestEntry { body: string; }
interface Recovery { draft: Draft; }
interface EditingSession { id: string; baseRevision: number; }

const collections: Record<LibraryView, [string, string]> = {
  notes: ['Your knowledge journal', 'Capture an idea or open a note from your library.'],
  favorites: ['Favorites', 'Mark a note as a favorite from its note menu to find it here.'],
  recent: ['Recent notes', 'Notes updated in the last two weeks appear here.'],
  today: ['On this day', 'Find notes written on this date in earlier years.'],
  archive: ['Archive', 'Open an archived note and choose Unarchive to return it to your library.'],
  trash: ['Trash', 'Select a deleted item to restore it or delete it permanently.'],
};

const writer = new OperationQueue();

const FORMAT_ACTIONS: Array<{ id: string; icon: string; label: string }> = [
  { id: 'Heading', icon: 'H', label: 'Heading' },
  { id: 'Bold', icon: 'B', label: 'Bold' },
  { id: 'Italic', icon: 'I', label: 'Italic' },
  { id: 'List', icon: '—', label: 'List' },
  { id: 'Task', icon: '[ ]', label: 'Task' },
  { id: 'Quote', icon: '“', label: 'Quote' },
  { id: 'Code', icon: '</>', label: 'Code' },
  { id: 'Link', icon: '↗', label: 'Link' },
  { id: 'Wiki link', icon: '§', label: 'Wiki link' },
  { id: 'Date', icon: 'Today', label: 'Date' },
  { id: 'Mermaid', icon: 'Chart', label: 'Diagram' },
];

function download(name: string, content: BlobPart, type: string) {
  const href = URL.createObjectURL(new Blob([content], { type }));
  const anchor = document.createElement('a'); anchor.href = href; anchor.download = name; anchor.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export default function Journal({ localStorage }: { localStorage: boolean }) {
  const router = useRouter();
  const [notes, setNotes] = useState<ManifestEntry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [loadError, setLoadError] = useState('');
  const [saveState, setSaveState] = useState<SaveState>('loading');
  const [mode, setMode] = useState<EditorMode>('edit');
  const [view, setView] = useState<LibraryView>('notes');
  const [sort, setSort] = useState<LibrarySort>('updated');
  const [query, setQuery] = useState('');
  const [searchResult, setSearchResult] = useState<SearchResults>({ query: '', request: 0, ids: [] });
  const searchRequest = useRef(0);
  const [, setLinkVersion] = useState(0);
  const [indexVersion, setIndexVersion] = useState(0);
  const [indexing, setIndexing] = useState(false);
  const [indexRetry, setIndexRetry] = useState(0);
  const journalIndex = useRef(new JournalIndex());
  const [searchDrawer, setSearchDrawer] = useState(false);
  const [manifestError, setManifestError] = useState('');
  const [manifestRetry, setManifestRetry] = useState(0);
  const [backVisible, setBackVisible] = useState(false);
  const [offlineUnavailable, setOfflineUnavailable] = useState(false);
  const [signOutError, setSignOutError] = useState('');
  const signOutChannel = useRef<BroadcastChannel | null>(null);
  const releaseTab = useRef<(() => void) | null>(null);
  const preparing = useRef<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [saveIssue, setSaveIssue] = useState<{ id: string; title: string } | null>(null);
  const [navOpen, setNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [graphOpen, setGraphOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState('');
  const [backingUp, setBackingUp] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.undo ? 12000 : 6500);
    return () => clearTimeout(timer);
  }, [toast]);
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [cursor, setCursor] = useState([1, 1]);
  const [theme, setTheme] = useState<'dark' | 'light' | 'system'>('light');
  const [spellcheck, setSpellcheck] = useState(true);
  const [editorWidth, setEditorWidth] = useState(780);
  const [offlinePinned, setOfflinePinned] = useState(false);
  const [pdfExpanded, setPdfExpanded] = useState(false);
  const [pdfPage, setPdfPage] = useState(1);
  const [readyId, setReadyId] = useState<string | null>(null);
  const [panel, setPanel] = useState<'details' | 'menu' | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [wide, setWide] = useState(false);
  const [retry, setRetry] = useState(0);
  const [commandIndex, setCommandIndex] = useState(0);
  const editor = useRef<EditorView | null>(null);
  const positions = useRef(new Map<string, EditorPosition>());
  const reader = useRef<HTMLElement>(null);
  const pendingScroll = useRef<number | string | null>(null);
  const readHistory = useRef<{ id: string; top: number }[]>([]);
  const returnMode = useRef<'edit' | 'split'>('edit');
  const editorTop = useRef(0);
  const session = useRef<EditingSession | null>(null);
  const [conflictCopy, setConflictCopy] = useState<ManifestEntry | null>(null);
  const acknowledgedDrafts = useRef(new WeakSet<Draft>());
  const pendingDrafts = useRef(new Map<string, Draft>());
  const revisions = useRef(new Map<string, number>());
  useEffect(() => {
    const screen = matchMedia('(min-width: 1100px)');
    const resize = () => { setWide(screen.matches); if (!screen.matches) setMode(value => value === 'split' ? 'edit' : value); };
    resize(); screen.addEventListener('change', resize);
    return () => screen.removeEventListener('change', resize);
  }, []);
  const searchRef = useRef<HTMLInputElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSave = useRef<(() => Promise<void>) | null>(null);
  const activeRef = useRef<string | null>(null);
  const titleRef = useRef('');
  const bodyRef = useRef('');
  const notesRef = useRef<ManifestEntry[]>([]);
  const bodies = useRef(new Map<string, { body: string; revision: number }>());
  const worker = useRef<Worker | null>(null);
  activeRef.current = activeId; titleRef.current = title; bodyRef.current = body; notesRef.current = notes;

  const active = useMemo(() => notes.find((note) => note.id === activeId) || null, [notes, activeId]);
  const visibleNotes = useMemo(() => {
    const now = new Date();
    const collection = notes.filter((note) => {
      if ((view === 'trash') !== !!note.deletedAt) return false;
      if (view !== 'trash' && (view === 'archive') !== !!note.archivedAt) return false;
      if (view === 'favorites' && !note.favorite) return false;
      if (view === 'recent' && note.updated < Date.now() - 1000 * 60 * 60 * 24 * 14) return false;
      if (view === 'today') { const date = new Date(note.created); if (date.getMonth() !== now.getMonth() || date.getDate() !== now.getDate() || date.getFullYear() === now.getFullYear()) return false; }
      return true;
    });
    return rankNotes(collection, query, currentSearchIds(searchResult, query, searchRequest.current));
  }, [notes, view, query, searchResult]);

  const updateEntry = useCallback((entry: ManifestEntry) => {
    const replace = (items: ManifestEntry[]) => items.map(item => item.id === entry.id ? entry : item);
    notesRef.current = replace(notesRef.current);
    setNotes(replace);
  }, []);

  const refreshManifest = useCallback(async () => { const next = await api<ManifestEntry[]>('/api/manifest'); setNotes(next); return next; }, []);

  useEffect(() => onOfflineStorageError(() => setOfflineUnavailable(true)), []);

  useEffect(() => {
    (async () => {
      const [savedTheme, savedSpellcheck, savedWidth, savedSort] = await Promise.all([getPreference<'dark' | 'light' | 'system'>('theme'), getPreference<boolean>('spellcheck'), getPreference<number>('editorWidth'), getPreference<LibrarySort>('sort')]);
      if (savedTheme) setTheme(savedTheme); if (typeof savedSpellcheck === 'boolean') setSpellcheck(savedSpellcheck); if (savedWidth) setEditorWidth(savedWidth);
      if (savedSort) setSort(savedSort);
      let manifest: ManifestEntry[];
      try { manifest = await api<ManifestEntry[]>('/api/manifest'); await cacheManifest(manifest); }
      catch (error) {
        const cached = error instanceof ApiError && error.kind === 'network' && await getCachedManifest();
        if (!cached) { setManifestError('Your library could not be loaded.'); return; }
        manifest = cached;
        setToast({ text: 'Offline library loaded from this device.' });
      }
      setManifestError('');
      setNotes(manifest); setLoaded(true);
    })();
  }, [manifestRetry]);

  useEffect(() => { if (loaded) void cacheManifest(notes); }, [loaded, notes]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    setPreference('theme', theme);
  }, [theme]);

  useEffect(() => {
    const unauthorized = () => { router.push('/login'); router.refresh(); };
    window.addEventListener('auth:unauthorized', unauthorized);
    return () => window.removeEventListener('auth:unauthorized', unauthorized);
  }, [router]);

  useEffect(() => {
    const searchWorker = new Worker(new URL('../lib/search.worker.ts', import.meta.url), { type: 'module' });
    searchWorker.onmessage = (event) => { if (event.data.type === 'results' && event.data.request === searchRequest.current) setSearchResult(event.data); };
    worker.current = searchWorker;
    journalIndex.current = new JournalIndex();
    return () => { searchWorker.terminate(); worker.current = null; };
  }, []);

  useEffect(() => {
    const changes = journalIndex.current.update(notes, note => {
      const draft = pendingDrafts.current.get(note.id);
      const saved = bodies.current.get(note.id);
      return draft?.body ?? (saved?.revision === note.revision ? saved.body : undefined);
    });
    if (changes.docs.length || changes.removed.length) {
      worker.current?.postMessage({ type: 'index', ...changes });
      setLinkVersion(value => value + 1);
    }
  }, [notes, title, body, indexVersion]);
  useEffect(() => {
    worker.current?.postMessage({ type: 'search', query, request: ++searchRequest.current });
  }, [query, notes, title, body, indexVersion]);

  const needsIndex = !!activeId || graphOpen || !!query.trim();
  useEffect(() => {
    if (!needsIndex) return;
    const missing = notes.filter(note => note.type === 'md' && !note.deletedAt && bodies.current.get(note.id)?.revision !== note.revision);
    if (!missing.length) { setIndexing(false); return; }
    const controller = new AbortController();
    setIndexing(true);
    (async () => {
      for (const note of missing) {
        if (controller.signal.aborted) return;
        if (bodies.current.get(note.id)?.revision === note.revision) continue;
        try {
          const cached = await getCachedNote(note.id);
          const result = cached?.revision === note.revision ? cached : await api<NoteResponse>('/api/notes/' + note.id, { signal: controller.signal }, 0);
          if (controller.signal.aborted) return;
          if (result.revision !== note.revision) {
            if ('title' in result && result.revision > note.revision) {
              bodies.current.set(note.id, result);
              updateEntry(result);
            }
            continue;
          }
          bodies.current.set(note.id, result);
          setIndexVersion(value => value + 1);
        } catch { if (controller.signal.aborted) return; }
      }
      if (!controller.signal.aborted) setIndexing(false);
    })();
    return () => controller.abort();
  }, [needsIndex, notes, indexRetry, updateEntry]);
  useEffect(() => {
    const retryIndex = () => setIndexRetry(value => value + 1);
    window.addEventListener('online', retryIndex);
    return () => window.removeEventListener('online', retryIndex);
  }, []);

  useEffect(() => {
    session.current = null;
    setReadyId(null); setRecovery(null); setLoadError(''); setSaveState('loading'); setOfflinePinned(false);
    setTitle(active?.title || ''); setBody('');
    if (!active || active.type !== 'md') return;
    const controller = new AbortController();
    const id = active.id;
    (async () => {
      await writer.enqueue(async () => undefined);
      const cached = await getCachedNote(id);
      if (controller.signal.aborted) return;
      setOfflinePinned(!!cached?.offline);
      try {
        const cloud = await api<NoteResponse>(`/api/notes/${id}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        session.current = { id, baseRevision: cloud.revision };
        setSaveState('saved');
        bodies.current.set(id, cloud); setTitle(cloud.title); setBody(cloud.body); updateEntry(cloud);
        await cacheNote({ id, body: cloud.body, revision: cloud.revision, updated: cloud.updated, lastOpened: Date.now(), offline: !!cached?.offline });
        const draft = pendingDrafts.current.get(id) ?? await getDraft(id);
        if (controller.signal.aborted) return;
        if (!cloud.deletedAt && draft && (draft.body !== cloud.body || draft.title !== cloud.title)) setRecovery({ draft });
      } catch (error) {
        if (controller.signal.aborted) return;
        if (cached && (!navigator.onLine || (error instanceof ApiError && error.kind === 'network'))) {
          const draft = pendingDrafts.current.get(id) ?? await getDraft(id);
          if (controller.signal.aborted) return;
          bodies.current.set(id, cached);
          session.current = { id, baseRevision: draft?.baseRevision ?? cached.revision };
          setBody(draft?.body ?? cached.body); setTitle(draft?.title ?? active.title); setSaveState('offline');
        } else setLoadError(error instanceof Error ? error.message : 'This note could not be loaded');
      }
      if (!controller.signal.aborted) setReadyId(id);
    })();
    return () => controller.abort();
  }, [active?.id, retry]);

  useEffect(() => {
    if (active?.type !== 'pdf') return;
    let cancelled = false;
    setPdfExpanded(false); setPdfPage(1);
    getPreference<number>(`pdf-page:${active.id}`).then(page => { if (!cancelled) setPdfPage(page || 1); });
    return () => { cancelled = true; };
  }, [active?.id, active?.type]);

  const commitDraft = useCallback(async (draft: Draft, editing?: EditingSession) => {
    if (acknowledgedDrafts.current.has(draft)) return true;
    const { id, title, body } = draft;
    const current = () => activeRef.current === id && session.current === editing && pendingDrafts.current.get(id) === draft;
    const baseRevision = editing?.baseRevision ?? draft.baseRevision;
    if (current()) setSaveState('saving');
    let acknowledged: ManifestEntry | undefined;
    let conflict: ManifestEntry | undefined;
    try {
      if (!navigator.onLine) throw new ApiError('Offline', 0, 'network');
      acknowledged = await api<ManifestEntry>(`/api/notes/${id}`, { method: 'PATCH', ...json({ title, body, baseRevision }) }, 0);
    } catch (error) {
      if (error instanceof ApiError && error.kind === 'conflict') {
        const details = error.details as { current?: ManifestEntry; conflict?: ManifestEntry } | undefined;
        if (details?.current) updateEntry(details.current);
        conflict = details?.conflict;
      }
      if (!conflict) {
        setSaveIssue({ id, title });
        if (current()) setSaveState(navigator.onLine ? 'failed' : 'offline');
        if (pendingDrafts.current.get(id) === draft) await queueSync({ noteId: id, method: 'PATCH', payload: { title, body, baseRevision }, created: draft.updated });
        return false;
      }
    }

    if (acknowledged) {
      if (editing) editing.baseRevision = acknowledged.revision;
      bodies.current.set(id, { body, revision: acknowledged.revision });
      updateEntry(acknowledged);
      if (current()) setSaveState('saved');
    } else if (conflict) {
      setNotes(items => items.some(item => item.id === conflict.id) ? items : [conflict, ...items]);
      setConflictCopy(conflict);
      if (current()) setSaveState('conflict');
    }
    acknowledgedDrafts.current.add(draft);
    const latest = pendingDrafts.current.get(id);
    if (latest === draft) pendingDrafts.current.delete(id);
    await deleteDraft(id, draft);
    if (acknowledged && latest && latest !== draft && editing && latest.baseRevision === baseRevision) {
      latest.baseRevision = acknowledged.revision;
      await putDraft(latest);
    }
    for (const op of await queuedSyncs()) if (op.noteId === id && op.key && (op.created < draft.updated || (op.created === draft.updated && op.payload.body === body && op.payload.title === title))) await removeSync(op.key);
    if (!pendingDrafts.current.has(id)) setSaveIssue(issue => issue?.id === id ? null : issue);
    if (acknowledged) {
      const cached = await getCachedNote(id);
      await cacheNote({ id, body, revision: acknowledged.revision, updated: acknowledged.updated, lastOpened: Date.now(), offline: !!cached?.offline });
    }
    return true;
  }, [updateEntry]);

  const flush = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const save = pendingSave.current;
    pendingSave.current = null;
    return save?.();
  }, []);

  const saveCurrent = useCallback(() => {
    if (pendingSave.current) return flush();
    const editing = session.current;
    const draft = editing && pendingDrafts.current.get(editing.id);
    if (draft) return writer.enqueue(() => commitDraft(draft, editing));
  }, [commitDraft, flush]);

  const scheduleSave = useCallback((nextTitle: string, nextBody: string, recovered?: Draft) => {
    const editing = session.current;
    const entry = notesRef.current.find(note => note.id === activeRef.current);
    if (preparing.current || !editing || editing.id !== entry?.id || entry.deletedAt || loadError) return;
    if (recovered) editing.baseRevision = recovered.baseRevision;
    const updated = Math.max(Date.now(), (revisions.current.get(entry.id) ?? 0) + 1);
    revisions.current.set(entry.id, updated);
    const draft = { id: entry.id, title: nextTitle, body: nextBody, baseRevision: editing.baseRevision, updated };
    pendingDrafts.current.set(entry.id, draft);
    setIndexVersion(value => value + 1);
    setSaveState('unsaved');
    void putDraft(draft);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    pendingSave.current = () => writer.enqueue(async () => { await commitDraft(draft, editing); });
    saveTimer.current = setTimeout(flush, 900);
  }, [commitDraft, flush, loadError, setIndexVersion]);

  const syncQueue = useCallback(() => writer.enqueue(async () => {
    if (!loaded || !navigator.onLine) return;
    for (const operation of await queuedSyncs()) {
      const editing = session.current?.id === operation.noteId ? session.current : undefined;
      const stored = pendingDrafts.current.get(operation.noteId) ?? await getDraft(operation.noteId);
      const draft = stored && stored.updated >= operation.created ? stored : { id: operation.noteId, ...operation.payload, updated: operation.created };
      const matching = editing?.baseRevision === draft.baseRevision ? editing : undefined;
      await commitDraft(draft, matching);
    }
  }), [commitDraft, loaded]);
  useEffect(() => { window.addEventListener('online', syncQueue); void syncQueue(); return () => window.removeEventListener('online', syncQueue); }, [syncQueue]);

  const reportAction = useCallback((label: string, operation: () => Promise<void>) => {
    return operation().catch(error => { setToast({ text: `${label} failed. ${error instanceof Error ? error.message : 'Try again.'}` }); });
  }, [setToast]);

  const createNote = useCallback(async (options: { title?: string; body?: string; tags?: string[] } = { body: '' }) => {
    flush();
    const entry = await writer.enqueue(() => api<ManifestEntry>('/api/notes', { method: 'POST', ...json(options) }));
    flush(); setNotes((previous) => [entry, ...previous]); setActiveId(entry.id); setView('notes'); setQuery(''); setMode('edit'); setNavOpen(false);
  }, [flush, setNavOpen]);

  const dailyNote = useCallback(async () => {
    const key = localDateKey(); const existing = notesRef.current.find((note) => !note.deletedAt && !note.archivedAt && note.tags.includes(`daily:${key}`));
    if (existing) { flush(); setMode('edit'); setActiveId(existing.id); setNavOpen(false); return; }
    const template = await getPreference<string>('dailyTemplate') || `# ${key}\n\n## Notes\n\n- `;
    await createNote({ title: key, body: template, tags: [`daily:${key}`, 'daily'] });
  }, [createNote, flush, setNavOpen]);

  const patchEntry = useCallback(async (id: string, patch: Record<string, unknown>) => writer.enqueue(async () => {
    const current = notesRef.current.find((note) => note.id === id); if (!current) throw new Error('The item is no longer in this library.');
    const updated = await api<ManifestEntry>(`/api/notes/${id}`, { method: 'PATCH', ...json({ ...patch, baseRevision: current.revision }) });
    const editing = session.current;
    if (editing?.id === id && editing.baseRevision === current.revision && updated.pathname === current.pathname) editing.baseRevision = updated.revision;
    updateEntry(updated); return updated;
  }), [updateEntry]);

  const runBulk = useCallback(async (action: string, patch: (note: ManifestEntry) => Record<string, unknown>) => {
    if (bulkBusy) return;
    setBulkBusy(true);
    flush();
    const failed: string[] = [];
    try {
      for (const id of selectedIds) {
        try {
          const note = notesRef.current.find(item => item.id === id);
          if (!note) throw new Error('The item is no longer in this library.');
          await patchEntry(id, patch(note));
        } catch { failed.push(id); }
      }
      setSelectedIds(failed);
      setToast({ text: `${action} succeeded for ${selectedIds.length - failed.length} of ${selectedIds.length} items.${failed.length ? ' Failed items are still selected for retry.' : ''}` });
    } finally { setBulkBusy(false); }
  }, [bulkBusy, flush, patchEntry, selectedIds]);

  const bulkAddTag = () => {
    const value = prompt('Add tag')?.trim();
    if (value) void runBulk('Add tag', note => ({ tags: [...new Set([...note.tags, value])] }));
  };

  const toggleOfflinePin = useCallback(async () => {
    if (!active || active.type !== 'md') return;
    const next = !offlinePinned;
    if (offlineUnavailable) return;
    const cached = await getCachedNote(active.id);
    const saved = cached ?? await api<NoteResponse>('/api/notes/' + active.id);
    const cachedSuccessfully = await cacheNote({ id: active.id, body: saved.body, revision: saved.revision, updated: saved.updated, lastOpened: Date.now(), offline: next });
    if (!cachedSuccessfully) return;
    setOfflinePinned(next); setToast({ text: next ? 'Available offline on this device.' : 'Offline pin removed.' });
  }, [active, offlinePinned, offlineUnavailable, setOfflinePinned, setToast]);

  const trashActive = useCallback(async () => {
    if (!active) return; flush(); const removed = active;
    await patchEntry(active.id, { deleted: true }); setActiveId(null);
    setToast({ text: `“${removed.title}” moved to Trash`, undo: async () => { await patchEntry(removed.id, { deleted: false }); setActiveId(removed.id); setToast(null); } });
  }, [active, flush, patchEntry, setToast]);

  const permanentDelete = useCallback(async () => {
    if (!active?.deletedAt || !confirm(`Permanently delete “${active.title}”? This cannot be undone.`)) return;
    await writer.enqueue(() => api(`/api/notes/${active.id}`, { method: 'DELETE' }));
    setPanel(null);
    setNotes((previous) => previous.filter((note) => note.id !== active.id)); setActiveId(null); await Promise.all([deleteDraft(active.id), deleteCachedNote(active.id)]);
  }, [active, setPanel]);

  const handleFile = useCallback(async (file: File) => {
    if (/\.zip$/i.test(file.name)) { flush(); setNavOpen(false); setRestoreFile(file); return; }
    if (/\.(md|markdown)$/i.test(file.name)) { if (!confirm('Import this Markdown file as a new note?')) return; await createNote({ title: file.name.replace(/\.(md|markdown)$/i, ''), body: await file.text(), tags: ['imported'] }); return; }
    if (file.type === 'application/json' || file.name.endsWith('.json')) {
      let data: unknown;
      try { data = JSON.parse(await file.text()); }
      catch { setToast({ text: 'This JSON file could not be read.' }); return; }
      if (!Array.isArray(data) || !data.some(item => typeof item?.body === 'string')) {
        setToast({ text: 'No Markdown notes found in this JSON backup.' }); return;
      }
      if (!confirm('Markdown entries in this file will be created as new notes. Continue?')) return;
      for (const item of data) if (typeof item?.body === 'string') await createNote(item);
      return;
    }
    if (file.type !== 'application/pdf') { setToast({ text: 'Choose a PDF, Markdown, or JSON backup file.' }); return; }
    flush(); setUploading(true); setUploadProgress(10);
    try {
      let entry: ManifestEntry;
      if (localStorage) {
        const data = new FormData();
        data.append('file', file);
        entry = await api<ManifestEntry>('/api/pdfs', { method: 'POST', body: data });
      } else {
        const { upload } = await import('@vercel/blob/client');
        const blob = await upload(`files/${crypto.randomUUID()}-${file.name}`, file, { access: 'private', handleUploadUrl: '/api/upload', onUploadProgress: ({ percentage }) => setUploadProgress(Math.round(percentage)) });
        entry = await api<ManifestEntry>('/api/pdfs', { method: 'POST', ...json({ title: file.name, pathname: blob.pathname, size: file.size }) });
      }
      flush(); setNotes((previous) => [entry, ...previous]); setActiveId(entry.id); setNavOpen(false);
    } catch (error) { setToast({ text: error instanceof Error ? error.message : 'Upload failed. Try again.' }); }
    finally { setUploading(false); setUploadProgress(0); }
  }, [createNote, flush, localStorage]);

  const exportJson = useCallback(async () => {
    try {
      const manifest = await api<ManifestEntry[]>('/api/manifest');
      const backup = [];
      for (const note of manifest.filter(item => item.type === 'md')) {
        const cached = await getCachedNote(note.id);
        if (cached?.revision === note.revision) backup.push({ ...note, body: cached.body });
        else backup.push(await api<NoteResponse>(`/api/notes/${note.id}`));
      }
      download(`travelers-log-${localDateKey()}.json`, JSON.stringify(backup, null, 2), 'application/json');
    } catch (error) { setToast({ text: error instanceof Error ? error.message : 'Backup failed. Try again.' }); }
  }, [setToast]);
  const exportZip = useCallback(async () => {
    if (backingUp) return;
    setBackingUp(true);
    try {
      flush();
      await writer.enqueue(async () => undefined);
      const hasPendingDrafts = pendingDrafts.current.size || (await allDrafts()).length || (await queuedSyncs()).length;
      const JSZip = (await import('jszip')).default;
      const zip = new JSZip();
      const manifest = await api<ManifestEntry[]>('/api/manifest');
      for (const note of manifest) {
        const filename = backupFilename(note);
        if (zip.file(filename)) throw new Error('Two entries share a backup filename. Rename one and try again.');
        if (note.type === 'md') {
          const current = await api<NoteResponse>('/api/notes/' + note.id);
          if (current.revision !== note.revision) throw new Error('An entry changed during backup. Try again.');
          zip.file(filename, current.body);
        } else {
          const response = await fetch('/api/files/' + note.id);
          if (!response.ok) throw new Error('Could not export ' + note.title);
          zip.file(filename, await response.arrayBuffer());
        }
      }
      zip.file('manifest.json', JSON.stringify(manifest, null, 2));
      download(`travelers-log-${localDateKey()}.zip`, await zip.generateAsync({ type: 'blob' }), 'application/zip');
      setToast({ text: hasPendingDrafts ? 'Backup downloaded with saved entries. Pending drafts are still on this device.' : 'ZIP backup downloaded.' });
    } catch (error) { setToast({ text: error instanceof Error ? error.message : 'ZIP export failed. Try again.' }); }
    finally { setBackingUp(false); }
  }, [backingUp, flush, setBackingUp, setToast]);

  const holdTab = useCallback(() => {
    if (!navigator.locks || releaseTab.current) return;
    const controller = new AbortController();
    let release: () => void = () => undefined;
    const held = new Promise<void>(resolve => { release = resolve; });
    void navigator.locks.request('travelers-log-tabs', { mode: 'shared', signal: controller.signal }, () => held)
      .catch(() => undefined);
    releaseTab.current = () => {
      releaseTab.current = null;
      release();
      controller.abort();
    };
  }, []);

  const prepareSignOut = useCallback(async (id: string) => {
    preparing.current = id;
    setSigningOut(true);
    await flush();
    await writer.enqueue(async () => undefined);
    if (preparing.current !== id) return false;
    const draft = pendingDrafts.current.values().next().value;
    if (draft) {
      setSaveIssue(draft);
      return false;
    }
    await closePrivateDatabase();
    if (preparing.current !== id) return false;
    releaseTab.current?.();
    return true;
  }, [flush, setSaveIssue, setSigningOut]);

  const prepareRef = useRef(prepareSignOut);
  prepareRef.current = prepareSignOut;
  const cancelSignOut = useCallback(() => {
    preparing.current = null;
    holdTab();
    setSigningOut(false);
  }, [holdTab, setSigningOut]);

  useEffect(() => {
    holdTab();
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('travelers-log-session');
    signOutChannel.current = channel;
    if (channel) channel.onmessage = async ({ data }) => {
      if (data.type === 'prepare' && !preparing.current) {
        if (!await prepareRef.current(data.id)) channel.postMessage({ type: 'pending', id: data.id });
      }
      if (data.type === 'cancel' && preparing.current === data.id) cancelSignOut();
      if (data.type === 'done') { await closePrivateDatabase(); router.push('/login'); router.refresh(); }
    };
    return () => { channel?.close(); signOutChannel.current = null; releaseTab.current?.(); };
  }, [cancelSignOut, holdTab, router]);

  const logout = useCallback(async () => {
    if (preparing.current) return;
    const readied = async () => {
      const id = crypto.randomUUID();
      const channel = signOutChannel.current;
      const controller = new AbortController();
      const receive = ({ data }: MessageEvent) => {
        if (data.type === 'pending' && data.id === id) controller.abort(new Error('Another journal tab has pending edits. Save them there and retry sign-out.'));
      };
      let done = false;
      channel?.addEventListener('message', receive);
      const timeout = setTimeout(() => controller.abort(new Error('Another journal tab did not close its connection. Close other journal tabs and retry sign-out.')), 4000);
      try {
        setSignOutError('');
        channel?.postMessage({ type: 'prepare', id });
        if (!await prepareSignOut(id)) throw new Error('Save pending edits before signing out.');
        const finish = async () => {
          await syncQueue();
          const [draft] = await allDrafts();
          const [pending] = await queuedSyncs();
          if (draft || pending) {
            setSaveIssue(draft ?? { id: pending.noteId, title: pending.payload.title });
            throw new Error('Save pending edits before signing out.');
          }
          setSaveIssue(null);
          await clearPrivateData();
          await api('/api/logout', { method: 'POST' }, 0);
        };
        if (navigator.locks) await navigator.locks.request('travelers-log-tabs', { signal: controller.signal }, finish);
        else if (!channel) await finish();
        else throw new Error('This browser could not verify other journal tabs. Close them and sign out in a browser that supports tab coordination.');
        done = true;
        channel?.postMessage({ type: 'done', id });
        router.push('/login'); router.refresh();
      } catch (error) {
        setSignOutError(error instanceof Error ? error.message : 'Sign-out failed. Try again.');
      } finally {
        clearTimeout(timeout);
        channel?.removeEventListener('message', receive);
        if (!done) { channel?.postMessage({ type: 'cancel', id }); cancelSignOut(); }
      }
    };
    if (navigator.locks) await navigator.locks.request('travelers-log-sign-out', { ifAvailable: true }, lock => lock ? readied() : undefined);
    else await readied();
  }, [cancelSignOut, prepareSignOut, router, setSaveIssue, syncQueue]);

  const retryDraft = async () => {
    if (!saveIssue) return;
    await flush();
    const draft = pendingDrafts.current.get(saveIssue.id) ?? await getDraft(saveIssue.id);
    if (draft) {
      const editing = session.current?.id === draft.id && session.current.baseRevision === draft.baseRevision ? session.current : undefined;
      if (await writer.enqueue(() => commitDraft(draft, editing)) && activeRef.current === draft.id) setRetry(value => value + 1);
    } else await syncQueue();
  };

  const select = useCallback((id: string) => { readHistory.current = []; setPanel(null); flush(); setActiveId(id); setMode('edit'); setNavOpen(false); }, [flush, setPanel, setNavOpen]);
  const enterMode = useCallback((next: EditorMode) => {
    if (next === mode || (next === 'split' && !wide)) return;
    if (mode === 'edit' || mode === 'split') {
      returnMode.current = mode;
      editorTop.current = editor.current?.scrollDOM.scrollTop || 0;
    }
    if (next === 'read' && mode === 'split') {
      pendingScroll.current = reader.current?.scrollTop || 0;
      readHistory.current = [];
    } else if (next === 'read') {
      const scroller = editor.current?.scrollDOM;
      const ratio = scroller ? scroller.scrollTop / Math.max(1, scroller.scrollHeight - scroller.clientHeight) : 0;
      pendingScroll.current = -ratio;
      readHistory.current = [];
    }
    setBackVisible(false); setPanel(null); setMode(next);
  }, [wide, mode, setBackVisible, setPanel]);
  const restoreRead = useCallback(() => {
    const article = reader.current;
    const target = pendingScroll.current;
    if (!article || target === null) return;
    if (typeof target === 'string') document.getElementById(target)?.scrollIntoView({ block: 'start' });
    else article.scrollTop = target < 0 ? -target * (article.scrollHeight - article.clientHeight) : target;
    pendingScroll.current = null;
  }, []);
  useEffect(() => {
    if (mode === 'read' && reader.current?.querySelector('[data-rendered]')) restoreRead();
  }, [mode, restoreRead]);
  const leaveMode = useCallback(() => {
    setBackVisible(false);
    const prev = mode === 'read' && readHistory.current.pop();
    if (prev) { pendingScroll.current = prev.top; setActiveId(prev.id); return; }
    setMode(returnMode.current === 'split' && wide ? 'split' : 'edit');
    requestAnimationFrame(() => {
      const view = editor.current;
      if (view) { view.focus(); if (mode === 'read') view.scrollDOM.scrollTop = editorTop.current; }
    });
  }, [mode, wide, setBackVisible]);
  const openWikiLink = useCallback((target: string) => {
    const existing = notesRef.current.find((note) => note.type === 'md' && note.title.toLowerCase() === target.toLowerCase() && !note.deletedAt);
    if (!existing && !confirm(`Create the missing note “${target}”?`)) return;
    if (mode === 'read' && activeId) {
      setBackVisible(false);
      if (existing?.id === activeId) return;
      const article = reader.current;
      const atEnd = article && article.scrollTop + article.clientHeight >= article.scrollHeight - 1;
      readHistory.current.push({ id: activeId, top: atEnd ? -1 : article?.scrollTop || 0 });
      pendingScroll.current = 0; flush();
      if (existing) setActiveId(existing.id);
      else reportAction('Create note', () => createNote({ title: target, body: '# ' + target + '\n\n' }).then(() => setMode('read')));
    } else if (existing) select(existing.id);
    else reportAction('Create note', () => createNote({ title: target, body: '# ' + target + '\n\n' }));
  }, [createNote, select, mode, activeId, flush, reportAction, setBackVisible]);
  const statusLabel = ({ saved: 'Saved', saving: 'Saving…', offline: 'Offline', unsaved: 'Unsaved', failed: 'Sync failed', loading: 'Loading…', conflict: 'Saved as a conflict copy' } as const)[saveState];
  const stats = useMemo(() => { const words = body.trim() ? body.trim().split(/\s+/).length : 0; return { words, chars: body.length, minutes: Math.max(1, Math.ceil(words / 220)) }; }, [body]);
  const outline = useMemo(() => headings(body), [body]);
  const titleKey = active?.title.toLowerCase();
  const hasLink = (id: string, target: string) => journalIndex.current.targets(id).includes(target);
  const backlinks = titleKey ? notes.filter(note => !note.deletedAt && note.id !== activeId && hasLink(note.id, titleKey)) : [];
  const mentions = titleKey ? notes.filter(note => !note.deletedAt && note.id !== activeId &&
    journalIndex.current.mentions(note.id, titleKey) && !hasLink(note.id, titleKey)).slice(0, 8) : [];
  const related = active ? notes.filter(note => note.id !== active.id && !note.deletedAt &&
    (note.tags.some(tag => active.tags.includes(tag)) || hasLink(active.id, note.title.toLowerCase()))).slice(0, 8) : [];
  const live = graphOpen ? notes.filter(note => !note.deletedAt && !note.archivedAt && note.type === 'md') : [];
  const byTitle = new Map(live.map(note => [note.title.toLowerCase(), note.id]));
  const graph = {
    nodes: live.map(note => ({ id: note.id, title: note.title, favorite: note.favorite, tags: note.tags })),
    links: live.flatMap(note => journalIndex.current.targets(note.id).flatMap(title => {
      const target = byTitle.get(title);
      return target ? [{ source: note.id, target }] : [];
    })),
  };
  const indexTotal = notes.filter(note => note.type === 'md' && !note.deletedAt).length;
  const indexed = notes.filter(note => note.type === 'md' && !note.deletedAt && bodies.current.get(note.id)?.revision === note.revision).length;
  const indexStatus = indexed < indexTotal ? <div className="tl-recovery" role="status">{indexing
    ? `Indexing notes… ${indexed} of ${indexTotal}`
    : `${indexed} of ${indexTotal} notes indexed.`} {!indexing && <button onClick={() => setIndexRetry(value => value + 1)}>Retry indexing</button>}</div> : null;

  const commands = useMemo(() => [
    { label: 'New note', action: () => reportAction('Create note', createNote) }, { label: 'Open daily note', action: () => reportAction('Open daily note', dailyNote) }, { label: 'Save now', action: saveCurrent },
    { label: 'Toggle light / dark theme', action: () => setTheme((value) => value === 'dark' ? 'light' : 'dark') }, { label: 'Export Markdown notes', action: exportJson }, { label: 'Export ZIP', action: exportZip },
    ...(active?.type === 'md' && !active.deletedAt ? [
      { label: 'Read mode', action: () => enterMode('read') }, { label: 'Focus mode', action: () => enterMode('focus') },
      ...(wide ? [{ label: 'Split preview', action: () => enterMode('split') }] : []),
    ] : []), { label: 'Open knowledge graph', action: () => setGraphOpen(true) },
    ...notes.filter((note) => note.tags.includes('template') && note.type === 'md').map((note) => ({ label: `New from template: ${note.title}`, action: async () => createNote({ title: `New ${note.title}`, body: (await api<NoteResponse>('/api/notes/' + note.id)).body, tags: note.tags.filter((tag) => tag !== 'template') }) })),
  ].filter((command) => command.label.toLowerCase().includes(paletteQuery.toLowerCase())), [active, enterMode, wide, createNote, dailyNote, exportJson, exportZip, notes, paletteQuery, reportAction, saveCurrent, setTheme, setGraphOpen]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || document.querySelector('dialog[open]')) return;
      const mod = event.metaKey || event.ctrlKey;
      if (loaded && !signingOut && mod && event.key.toLowerCase() === 'k') { event.preventDefault(); setPaletteOpen(true); }
      if (loaded && !signingOut && mod && event.key.toLowerCase() === 's') { event.preventDefault(); void saveCurrent(); }
      if (loaded && !signingOut && mod && event.key.toLowerCase() === 'n') { event.preventDefault(); reportAction('Create note', createNote); }
      if (event.key === 'Escape') {
        if (pdfExpanded) setPdfExpanded(false);
        else if (navOpen) setNavOpen(false);
        else if (mode === 'focus' || mode === 'read') leaveMode();
      }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [createNote, reportAction, mode, saveCurrent, navOpen, leaveMode, pdfExpanded, loaded, signingOut]);

  const immersive = active?.type === 'md' && !active.deletedAt && (mode === 'focus' || mode === 'read');
  useEffect(() => {
    const viewport = window.visualViewport;
    if ((mode !== 'edit' && mode !== 'focus') || !viewport) return;
    const resize = () => {
      if (viewport.scale !== 1) return;
      document.documentElement.style.setProperty('--writing-height', viewport.height + 'px');
      if (editor.current?.hasFocus) editor.current.dispatch({ scrollIntoView: true });
    };
    resize(); viewport.addEventListener('resize', resize);
    return () => { viewport.removeEventListener('resize', resize); document.documentElement.style.removeProperty('--writing-height'); };
  }, [mode]);
  const ready = active?.type === 'pdf' || readyId === activeId;
  const closeNav = useCallback(() => setNavOpen(false), [setNavOpen]);
  const closePalette = () => { setPaletteOpen(false); setPaletteQuery(''); setCommandIndex(0); };
  const closePanel = () => setPanel(null);
  const recent = !active && view === 'notes' ? notes.reduce<ManifestEntry | undefined>((latest, note) =>
    !note.deletedAt && !note.archivedAt && (!latest || note.updated > latest.updated) ? note : latest, undefined) : undefined;
  if (!loaded) return <main className="tl-load-error" role="status">{manifestError ?
    <><p>{manifestError}</p><button onClick={() => setManifestRetry(value => value + 1)}>Retry</button></> : 'Loading library…'}</main>;
  return <div inert={signingOut} className={`tl-app mode-${immersive || mode === 'split' ? mode : 'edit'}`} style={{ '--editor-width': `${editorWidth}px` } as React.CSSProperties}>
    {!immersive && <>
      {navOpen && <button className="tl-backdrop" aria-label="Close library" onClick={closeNav} />}
      <Sidebar notes={visibleNotes} activeId={activeId} selectedIds={selectedIds} selecting={selecting} onSelectionMode={() => { setSelecting(!selecting); setSelectedIds([]); }}
        query={query} loaded={loaded} uploading={uploading} navOpen={navOpen} searchDrawer={searchDrawer} view={view} sort={sort} searchRef={searchRef} onQueryChange={setQuery}
        onSelect={select} onToggleSelect={id => setSelectedIds(ids => ids.includes(id) ? ids.filter(i => i !== id) : [...ids, id])}
        onView={v => { flush(); setView(v); setActiveId(null); setSelectedIds([]); setSelecting(false); }} onNew={() => reportAction('Create note', createNote)} onDaily={() => reportAction('Open daily note', dailyNote)} onUpload={file => { void handleFile(file).catch(error => setToast({ text: error.message || 'Import failed.' })); }} onBackup={exportZip} backingUp={backingUp}
        onSort={v => { setSort(v); setPreference('sort', v); }} onLogout={logout} onClose={closeNav} onCommands={() => { closeNav(); setPaletteOpen(true); }} />
    </>}
    <main className="tl-main">
      {!graphOpen && needsIndex && indexStatus}
      {!active && view === 'notes' ? <JournalCover recent={recent} onResume={select} onDaily={() => reportAction('Open daily note', dailyNote)} /> : !active ? <section className="tl-empty-state"><button className="tl-hamburger" aria-label="Open library" onClick={() => { setSearchDrawer(false); setNavOpen(true); }}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
      </button><div>
        <h1>{collections[view][0]}</h1><p>{collections[view][1]}</p>
        <button className="btn btn-secondary" onClick={() => { setView('notes'); setQuery(''); setNavOpen(!window.matchMedia('(min-width:961px)').matches); }}>Browse library</button></div></section> : <>
        {immersive && mode === 'read' ? <button className="tl-reader-back" data-visible={backVisible} onClick={leaveMode}>Back</button> :
        <header className={immersive ? 'journal-mode-header' : 'tl-topbar'}>
          {immersive ? <button onClick={leaveMode}>Done</button> : <button className="tl-hamburger" onClick={() => { setSearchDrawer(false); setNavOpen(true); }} aria-label="Open library">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>
          </button>}
          {(!immersive || mode === 'focus') && <input aria-label="Note title" className="tl-title-input" value={ready ? title : active.title} disabled={!ready || !!loadError || !!active.deletedAt}
            onChange={event => { setTitle(event.target.value); if (active.type === 'md') scheduleSave(event.target.value, bodyRef.current); }}
            onBlur={() => { if (active.type === 'pdf' && title.trim() && title !== active.title) void patchEntry(active.id, { title }); }} />}
          {active.type === 'md' && !active.deletedAt && mode !== 'read' && <span className={`tl-status ${saveState}`} role="status">
            <span className="status-indicator-dot" /><span>{statusLabel}</span>
          </span>}
          {saveState === 'failed' && <button onClick={saveCurrent}>Retry</button>}
          {immersive ? null : <>
            {active.type === 'md' && !active.deletedAt && <div className="tl-mode-switch" role="group" aria-label="Editor mode">
              {(wide ? ['edit','split','read','focus'] as const : ['edit','read','focus'] as const).map(item =>
                <button key={item} disabled={!ready || !!loadError} aria-pressed={mode === item} onClick={() => enterMode(item)}>{item}</button>)}</div>}
            <button className="tl-more" onClick={() => setPanel('menu')} aria-label="Note menu"><IconMore size={15} /></button>
          </>}
        </header>}
        {ready && recovery && !active.deletedAt && <div className="tl-recovery" role="alert"><span>A local draft differs from the saved note.</span>
          <button onClick={() => { setTitle(recovery.draft.title); setBody(recovery.draft.body); scheduleSave(recovery.draft.title, recovery.draft.body, recovery.draft); setRecovery(null); }}>Restore draft</button>
          <button onClick={() => { pendingDrafts.current.delete(recovery.draft.id); void deleteDraft(recovery.draft.id, recovery.draft); setRecovery(null); }}>Discard</button></div>}
        {uploading && <div className="tl-progress"><span style={{ width: `${uploadProgress}%` }} /></div>}
        <section className="tl-workspace">
          {!ready ? <div className="tl-editor-loading" role="status">Loading document…</div> : loadError ? <div className="tl-load-error" role="alert"><h2>Note unavailable</h2><p>{loadError}</p><button onClick={() => setRetry(v => v + 1)}>Retry loading</button></div>
          : active.type === 'pdf' ? <div className={pdfExpanded ? 'tl-pdf-view pdf-expanded' : 'tl-pdf-view'}><div className="tl-pdf-actions">
            <button onClick={event => { if (document.fullscreenElement) void document.exitFullscreen();
              else if (pdfExpanded) setPdfExpanded(false);
              else { const viewer = event.currentTarget.closest('.tl-pdf-view');
                if (viewer?.requestFullscreen) void viewer.requestFullscreen().catch(() => setPdfExpanded(true));
                else setPdfExpanded(true); } }}>{pdfExpanded ? 'Done' : <><span className="pdf-enter">Full screen</span><span className="pdf-exit">Done</span></>}</button>
            <label>Page <input type="number" min="1" value={pdfPage} onChange={event => { const page = Math.max(1, Number(event.target.value)); setPdfPage(page); setPreference(`pdf-page:${active.id}`, page); }} /></label>
            <a href={`/api/files/${active.id}`} download={active.title}>Download</a><a href={`/api/files/${active.id}`} target="_blank" rel="noreferrer">Open in tab</a>
            </div><iframe key={`${active.id}-${pdfPage}`} src={`/api/files/${active.id}#page=${pdfPage}`} title={active.title} /></div> : <>
            {!active.deletedAt && <div className="tl-edit-pane" hidden={mode === 'read'}>
              <div className="tl-formatbar" role="toolbar" aria-label="Formatting">
                {FORMAT_ACTIONS.map(action =>
                  <button key={action.id} title={action.label} onMouseDown={event => event.preventDefault()} onClick={() => {
                    const view = editor.current; if (view) { view.dispatch(formatSelection(view.state, action.id, localDateKey())); view.focus(); }
                  }}>
                    <span className="fmt-icon">{action.icon}</span>
                    <span className="fmt-label">{action.label}</span>
                  </button>)}
              </div>
              <CodeEditor key={active.id} noteId={active.id} editorRef={editor} positions={positions.current} value={body} focus={mode === 'focus'}
                spellcheck={spellcheck} onChange={value => { setBody(value); scheduleSave(titleRef.current, value); }} onCursor={(line, col) => setCursor([line, col])} />
            </div>}
            {(active.deletedAt || mode === 'read' || mode === 'split') && <article ref={reader} className="tl-read tl-scroll" onClick={event => {
              if (mode === 'read' && event.target === event.currentTarget && !window.getSelection()?.toString()) setBackVisible(value => !value);
            }}><div className="tl-read-inner">
              {mode !== 'read' && <div className="tl-read-meta">{rel(active.updated)} · {stats.words} words · {stats.minutes} min read</div>}<h1 className="tl-read-title">{title}</h1>
              <MarkdownView body={body} title={title} onWikiLink={openWikiLink} onReady={restoreRead} />
            </div></article>}
          </>}
        </section>
        {!immersive && !active.deletedAt && active.type === 'md' && ready && !loadError && <footer className="tl-editor-footer"><span>Ln {cursor[0]}, Col {cursor[1]}</span><span>{stats.words} words</span>
          <label>Width <input type="range" min="600" max="1100" value={editorWidth} onChange={e => { const v = Number(e.target.value); setEditorWidth(v); setPreference('editorWidth', v); }} /></label>
          <label><input type="checkbox" checked={spellcheck} onChange={e => { setSpellcheck(e.target.checked); setPreference('spellcheck', e.target.checked); }} />Spellcheck</label></footer>}
        {panel === 'details' && <JournalDialog title={mode === 'read' ? 'Outline' : 'Note details'} className="details-sheet" onClose={closePanel}>
          {!!outline.length && <section>{mode !== 'read' && <h2>Outline</h2>}{outline.map(item =>
            <button key={item.id} style={{ paddingLeft: 8 * item.level }} onClick={() => {
              closePanel();
              if (mode === 'read' || mode === 'split' || active.deletedAt) requestAnimationFrame(() => document.getElementById(item.id)?.scrollIntoView());
              else { enterMode('read'); pendingScroll.current = item.id; }
            }}>{item.text}</button>)}</section>}
          {mode !== 'read' && <>
            {([['Backlinks', backlinks], ['Unlinked mentions', mentions], ['Related', related]] as const).map(([label, items]) =>
              items.length > 0 && <section key={label}><h2>{label}</h2>{items.map(note => <button key={note.id} onClick={() => select(note.id)}>{note.title}</button>)}</section>)}
            <label>Tags<input aria-label="Tags, comma separated" defaultValue={active.tags.join(', ')} disabled={!!active.deletedAt}
              onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }}
              onBlur={event => { const tags = event.target.value.split(',').map(tag => tag.trim()).filter(Boolean);
                if (tags.join(',') !== active.tags.join(',')) void patchEntry(active.id, { tags }); }} /></label>
            {active.type === 'md' && !active.deletedAt && <button disabled={offlineUnavailable} onClick={toggleOfflinePin}>{offlinePinned ? 'Remove offline pin' : 'Make available offline'}</button>}
          </>}
        </JournalDialog>}
        {panel === 'menu' && <JournalDialog title="Note menu" onClose={closePanel}>
          <button onClick={() => setPanel('details')}>Note details</button>
          <button onClick={() => { closePanel(); setPaletteOpen(true); }}>Command palette</button>
          {active.deletedAt ? <><button onClick={() => patchEntry(active.id, { deleted: false }).then(() => { closePanel(); setView('notes'); })}>Restore</button><button onClick={permanentDelete}>Delete permanently</button></> : <>
            <button onClick={() => patchEntry(active.id, { favorite: !active.favorite })}>{active.favorite ? 'Remove favorite' : 'Add favorite'}</button>
            <button onClick={() => patchEntry(active.id, { pinned: !active.pinned })}>{active.pinned ? 'Unpin' : 'Pin'}</button>
            {active.type === 'md' && <button disabled={!ready || !!loadError} onClick={() => { closePanel(); reportAction('Duplicate note', () => createNote({ title: `${title} copy`, body, tags: active.tags })); }}>Duplicate</button>}
            <button onClick={() => { closePanel(); void patchEntry(active.id, { archived: !active.archivedAt }); }}>{active.archivedAt ? 'Unarchive' : 'Archive'}</button>
            <button className="danger" onClick={() => { closePanel(); void trashActive(); }}>Move to Trash</button></>}
        </JournalDialog>}
      </>}
    </main>
    {!immersive && !!selectedIds.length && <div className="tl-bulkbar"><strong>{selectedIds.length} selected</strong>
      {view === 'trash' ? <button disabled={bulkBusy} onClick={() => runBulk('Restore', () => ({ deleted: false }))}>Restore</button> : <><button disabled={bulkBusy} onClick={bulkAddTag}>Add tag</button>
      <button disabled={bulkBusy} onClick={() => runBulk('Archive', () => ({ archived: true }))}>Archive</button><button disabled={bulkBusy} onClick={() => runBulk('Trash', () => ({ deleted: true }))}>Trash</button></>}
      <button disabled={bulkBusy} onClick={() => setSelectedIds([])}>Cancel</button></div>}
    {!immersive && <nav className="tl-mobile-actions" aria-label="Mobile actions">
      <button onClick={() => { setSearchDrawer(false); setNavOpen(true); }}><IconBook size={20} aria-hidden />Library</button>
      <button onClick={() => { setSearchDrawer(true); setNavOpen(true); }}><IconSearch size={20} aria-hidden />Search</button>
      <button className="tl-mobile-new" onClick={() => reportAction('Create note', createNote)}><IconPlus size={20} aria-hidden />New</button>
      <button onClick={() => reportAction('Open daily note', dailyNote)}><IconCalendar size={20} aria-hidden />Daily</button>
      <button onClick={() => setPaletteOpen(true)}><IconCommands size={20} aria-hidden />Commands</button>
    </nav>}
    {restoreFile && <RestoreDialog archive={restoreFile} local={localStorage} onClose={() => setRestoreFile(null)} onFinish={refreshManifest} />}
    {paletteOpen && <JournalDialog title="Command palette" onClose={closePalette} className="tl-palette">
      <div className="tl-palette-search">
        <IconSearch size={14} className="tl-palette-search-icon" aria-hidden="true" />
        <input autoFocus aria-label="Find a command" value={paletteQuery} placeholder="Type a command or filter…" onChange={event => { setPaletteQuery(event.target.value); setCommandIndex(0); }}
          onKeyDown={event => {
            if (!commands.length) return;
            if (event.key === 'Enter') { void Promise.resolve(commands[commandIndex]?.action()).catch(error => setToast({ text: error.message })); closePalette(); }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              const next = (commandIndex + (event.key === 'ArrowDown' ? 1 : -1) + commands.length) % commands.length;
              setCommandIndex(next); document.getElementById(`command-${next}`)?.scrollIntoView({ block: 'nearest' });
            }
          }} />
      </div>
      <div className="tl-palette-list tl-scroll" role="menu">
        {commands.map((command, i) => <button id={`command-${i}`} key={command.label} role="menuitem" aria-current={i === commandIndex}
          onClick={() => { void Promise.resolve(command.action()).catch(error => setToast({ text: error.message })); closePalette(); }}>
          <span className="command-bullet" aria-hidden>›</span>
          <span className="command-text">{command.label}</span>
        </button>)}
        {!commands.length && <div className="tl-palette-empty">No matching commands found.</div>}
      </div>
      <div className="tl-palette-footer">
        <label className="tl-theme-picker">Theme <select value={theme} onChange={event => setTheme(event.target.value as typeof theme)}><option value="light">Paper (Light)</option><option value="dark">Espresso (Dark)</option><option value="system">System</option></select></label>
        <div className="tl-palette-keys">
          <span><kbd>↑↓</kbd> navigate</span>
          <span><kbd>↵</kbd> select</span>
          <span><kbd>esc</kbd> close</span>
        </div>
      </div>
    </JournalDialog>}
    {graphOpen && <JournalDialog title="Knowledge graph" onClose={() => setGraphOpen(false)} className="graph-dialog">{indexStatus}<KnowledgeGraph nodes={graph.nodes} links={graph.links} onOpen={id => { select(id); setGraphOpen(false); }} /></JournalDialog>}
    {(offlineUnavailable || signOutError || conflictCopy || saveIssue) && <div className="tl-save-issues">
      {offlineUnavailable && <div className="tl-recovery" role="status">Offline recovery is unavailable in this browser.</div>}
      {signOutError && <div className="tl-recovery" role="alert">{signOutError} <button onClick={logout}>Retry sign-out</button><button onClick={() => setSignOutError('')}>Dismiss</button></div>}
      {conflictCopy && <div className="tl-recovery" role="alert">Both versions were preserved. <button onClick={() => { select(conflictCopy.id); setConflictCopy(null); }}>Open conflict copy</button><button onClick={() => setConflictCopy(null)}>Dismiss</button></div>}
      {saveIssue && <div className="tl-recovery" role="alert">Changes to “{saveIssue.title || 'Untitled'}” need saving. <button onClick={retryDraft}>Retry save</button></div>}
    </div>}
    {toast && <div className="tl-toast" role="status"><span>{toast.text}</span>{toast.undo && <button onClick={toast.undo}>Undo</button>}<button aria-label="Dismiss" onClick={() => setToast(null)}><IconClose size={12} /></button></div>}
  </div>;
}
