'use client';

import { memo, useEffect, useMemo, useRef, type Ref, type ReactNode } from 'react';
import type { ManifestEntry } from '@/lib/blob';
import { rel } from '@/lib/time';
import {
  BrandLogo,
  IconSearch,
  IconClose,
  IconPlus,
  IconCommands,
  IconBook,
  IconStar,
  IconClock,
  IconCalendar,
  IconArchive,
  IconTrash,
  IconChevronRight,
  IconUpload,
  IconPin,
  IconCheck,
} from '@/components/Icons';

export type LibraryView = 'notes' | 'favorites' | 'recent' | 'archive' | 'trash' | 'today';
export type LibrarySort = 'updated' | 'created' | 'title' | 'pinned';

interface Props {
  notes: ManifestEntry[]; activeId: string | null; query: string; loaded: boolean; uploading: boolean; navOpen: boolean; searchDrawer: boolean;
  selectedIds: string[]; selecting: boolean; onSelectionMode: () => void; onCommands: () => void;
  view: LibraryView; sort: LibrarySort; searchRef: Ref<HTMLInputElement>;
  onQueryChange: (value: string) => void; onSelect: (id: string) => void; onToggleSelect: (id: string) => void; onView: (view: LibraryView) => void;
  onNew: () => void; onDaily: () => void; onBackup: () => void; backingUp: boolean; onUpload: (file: File) => void; onSort: (sort: LibrarySort) => void; onLogout: () => void; onClose: () => void;
}

const views: Array<[LibraryView, string, (props: { size?: number }) => ReactNode]> = [
  ['notes', 'Library', IconBook],
  ['favorites', 'Favorites', IconStar],
  ['recent', 'Recent', IconClock],
  ['today', 'On this day', IconCalendar],
  ['archive', 'Archive', IconArchive],
  ['trash', 'Trash', IconTrash],
];

function Sidebar({ notes, activeId, selectedIds, selecting, onSelectionMode, onCommands, query, loaded, uploading, navOpen, searchDrawer, view, sort, searchRef, onQueryChange, onSelect, onToggleSelect, onView, onNew, onDaily, backingUp, onBackup, onUpload, onSort, onLogout, onClose }: Props) {
  const drawer = useRef<HTMLElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const visible = useMemo(() => query.trim() ? notes : notes.slice().sort((a, b) => sort === 'title' ? a.title.localeCompare(b.title) : sort === 'created' ? b.created - a.created : sort === 'pinned' ? Number(b.pinned) - Number(a.pinned) || b.updated - a.updated : b.updated - a.updated), [notes, sort, query]);

  useEffect(() => {
    if (!navOpen || !drawer.current) return;
    const previous = document.activeElement as HTMLElement | null;
    const focusable = () => [
      ...drawer.current!.querySelectorAll<HTMLElement>('button,input,select,summary,[href]'),
      ...document.querySelectorAll<HTMLElement>('.tl-bulkbar button'),
    ].filter(item => !item.hasAttribute('disabled') && item.getClientRects().length > 0);
    const initial = searchDrawer ? drawer.current.querySelector<HTMLInputElement>('#library-search') : focusable()[0];
    initial?.focus();
    const handle = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); return; }
      if (event.key !== 'Tab') return;
      const items = focusable();
      const first = items[0]; const last = items.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', handle);
    return () => { document.removeEventListener('keydown', handle); previous?.focus(); };
  }, [navOpen, onClose, searchDrawer]);

  const moveFocus = (event: React.KeyboardEvent, index: number) => {
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'ArrowDown' ? Math.min(visible.length - 1, index + 1) : Math.max(0, index - 1);
    drawer.current?.querySelectorAll<HTMLButtonElement>('.tl-item')[next]?.focus();
  };

  return <aside ref={drawer} className={`tl-rail${navOpen ? ' nav-open' : ''}`} aria-label="Note library">
    <div className="tl-rail-head">
      <div className="tl-rail-title-row">
        <strong className="tl-rail-title">
          <BrandLogo size={22} className="tl-rail-icon" />
          <span>Traveler&apos;s Log</span>
        </strong>
        <span className="tl-rail-count mono" title={`${notes.length} entries in this view`}>{notes.length}</span>
        <button className="tl-library-close" onClick={onClose} aria-label="Close note library"><IconClose size={18} /></button>
      </div>
      <div className="tl-search-wrapper">
        <label className="sr-only" htmlFor="library-search">Search library</label>
        <IconSearch size={14} className="tl-search-icon" aria-hidden="true" />
        <input
          id="library-search"
          ref={searchRef}
          className="tl-search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search library, tags, body…"
        />
        {query && (
          <button
            type="button"
            className="tl-search-clear"
            onClick={() => { onQueryChange(''); drawer.current?.querySelector<HTMLInputElement>('#library-search')?.focus(); }}
            aria-label="Clear search"
          >
            <IconClose size={11} />
          </button>
        )}
      </div>
      <div className="tl-new-row">
        <button className="tl-new-btn tl-new-btn-primary" onClick={onNew}>
          <IconPlus size={13} aria-hidden />
          <span>New Note</span>
        </button>
        <button className="tl-new-btn" onClick={onCommands} title="Open command palette (Ctrl+K)">
          <IconCommands size={13} aria-hidden />
          <span>Commands</span>
        </button>
        <input ref={fileInput} type="file" accept="application/pdf,.md,.markdown,application/json,.zip" hidden onChange={(e) => { const file = e.target.files?.[0]; if (file) onUpload(file); e.target.value = ''; }} />
      </div>
    </div>
    <nav className="tl-smart-views" aria-label="Smart views">
      {views.map(([id, label, IconComponent]) => (
        <button key={id} aria-current={view === id ? 'page' : undefined} className={view === id ? 'active' : ''} onClick={() => onView(id)}>
          <span className="smart-icon" aria-hidden><IconComponent size={14} /></span>
          <span className="smart-label">{label}</span>
        </button>
      ))}
    </nav>
    <details className="library-options">
      <summary>
        <IconChevronRight size={12} className="options-chevron" aria-hidden />
        <span>Library tools</span>
      </summary>
      <div>
        <button onClick={onDaily}>
          <IconCalendar size={13} />
          <span>Daily Journal</span>
        </button>
        <button disabled={!loaded || uploading} onClick={() => fileInput.current?.click()}>
          <IconUpload size={13} />
          <span>Import files or restore ZIP</span>
        </button>
        <button disabled={!loaded || uploading || backingUp} onClick={onBackup}>{backingUp ? 'Preparing backup…' : 'Download ZIP backup'}</button>
        <label className="tl-sort">
          <span>Sort by</span>
          <select value={sort} onChange={(event) => onSort(event.target.value as LibrarySort)}>
            <option value="updated">Updated</option>
            <option value="created">Created</option>
            <option value="title">Title</option>
            <option value="pinned">Pinned</option>
          </select>
        </label>
      </div>
    </details>
    <div className="tl-selection-bar">
      <button className="select-notes" aria-pressed={selecting} onClick={onSelectionMode}>
        {selecting ? (
          <>
            <IconCheck size={12} />
            <span>Finish selection</span>
          </>
        ) : (
          <span>Select multiple notes</span>
        )}
      </button>
    </div>
    <div className="tl-list tl-scroll" role="listbox" aria-label={`${view} items`}>
      {visible.map((note, index) => <div className="tl-item-row" key={note.id}>
        {selecting && <input type="checkbox" checked={selectedIds.includes(note.id)} onChange={() => onToggleSelect(note.id)} aria-label={`Select ${note.title}`} />}
        <button role="option" aria-selected={note.id === activeId} className={`tl-item${note.id === activeId ? ' active' : ''}`} onClick={() => onSelect(note.id)} onKeyDown={(event) => moveFocus(event, index)}>
          <span className="tl-item-bar" />
          <span className="tl-item-title">
            {note.favorite && <span className="item-favorite" aria-label="Favorite"><IconStar size={11} filled /></span>}
            {note.pinned && <span className="item-pinned" aria-label="Pinned"><IconPin size={11} /></span>}
            {note.title || 'Untitled entry'}
          </span>
          <span className="tl-item-meta">
            <span className="meta-type">{note.type.toUpperCase()}</span>
            <span>·</span>
            <span>{rel(note.updated)}</span>
            {note.tags[0] && <span className="tag tag-accent-2" style={{ fontSize: '10px', padding: '1px 7px' }}>#{note.tags[0]}</span>}
          </span>
        </button>
      </div>)}
      {!loaded && Array.from({ length: 6 }, (_, index) => <div className="tl-list-skeleton" key={index} />)}
      {loaded && !visible.length && <div className="tl-empty">
        <div className="empty-icon-wrap" aria-hidden="true">
          <IconBook size={24} />
        </div>
        <p>
          {query ? <>No notes match &ldquo;{query}&rdquo;.</> : view === 'trash' ? 'Trash is empty.' : view === 'notes' ? 'Your journal library is currently empty.' : 'No notes in this collection.'}
        </p>
        {query ? (
          <button className="btn btn-secondary btn-sm" onClick={() => { onQueryChange(''); drawer.current?.querySelector<HTMLInputElement>('#library-search')?.focus(); }}>Clear search</button>
        ) : view === 'notes' ? (
          <button className="btn btn-primary btn-sm" onClick={onNew}>Create first entry</button>
        ) : null}
      </div>}
    </div>
    <div className="tl-rail-foot mono">
      <span className="foot-status">{loaded ? 'Private journal' : 'Loading library…'}</span>
      <button onClick={onLogout} title="Sign out of journal">Sign out</button>
    </div>
  </aside>;
}

export default memo(Sidebar);
