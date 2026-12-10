import { headings, parseWikiLinks } from './note-utils';
import MiniSearch from 'minisearch';

export interface SearchDocument { id: string; title: string; text: string; tags: string; headings: string; filename: string; }
export function createSearchIndex(documents: SearchDocument[] = []) {
  const index = new MiniSearch<SearchDocument>({ fields: ['title', 'text', 'tags', 'headings', 'filename'], storeFields: ['title'], searchOptions: { prefix: true, fuzzy: 0.2, boost: { title: 4, tags: 2 } } });
  index.addAll(documents);
  return index;
}

export interface SearchResults { query: string; request: number; ids: string[] }

export function currentSearchIds(result: SearchResults, query: string, request: number) {
  return result.query === query && result.request === request ? result.ids : [];
}

export function rankNotes<T extends { id: string; title: string; tags: string[] }>(notes: T[], query: string, ids: string[]) {
  const term = query.trim().toLowerCase();
  if (!term) return notes;
  const positions = new Map(ids.map((id, index) => [id, index]));
  return notes.map(note => {
    const title = note.title.toLowerCase();
    const tier = title === term ? 0 : title.includes(term) || note.tags.some(tag => tag.toLowerCase().includes(term)) ? 1 : 2;
    return { note, tier, position: positions.get(note.id) ?? Infinity };
  }).filter(hit => hit.tier < 2 || Number.isFinite(hit.position))
    .sort((a, b) => a.tier - b.tier || a.position - b.position).map(hit => hit.note);
}


export class JournalIndex {
  private entries = new Map<string, {
    title: string; tags: string; type: string; revision: number; body: string | undefined;
    targets: string[]; lowerText: string;
  }>();

  update(notes: { id: string; title: string; tags: string[]; type: string; revision: number }[], readBody: (note: { id: string; revision: number }) => string | undefined) {
    const removed = new Set(this.entries.keys());
    const docs: SearchDocument[] = [];
    for (const note of notes) {
      removed.delete(note.id);
      const body = readBody(note);
      const tags = note.tags.join(' ');
      const previous = this.entries.get(note.id);
      if (previous?.body === body && previous?.title === note.title && previous.tags === tags && previous.type === note.type && previous.revision === note.revision) continue;
      const text = body ?? '';
      const sameText = previous && previous.body === body;
      const targets = sameText ? previous.targets : [...new Set(parseWikiLinks(text).map(link => link.target.toLowerCase()))];
      this.entries.set(note.id, { title: note.title, tags, type: note.type, revision: note.revision, body, targets, lowerText: sameText ? previous.lowerText : text.toLowerCase() });
      docs.push({ id: note.id, title: note.title, text, tags, headings: headings(text).map(item => item.text).join(' '), filename: note.type === 'pdf' ? note.title : '' });
    }
    for (const id of removed) this.entries.delete(id);
    return { docs, removed: [...removed] };
  }

  targets(id: string) { return this.entries.get(id)?.targets ?? []; }
  mentions(id: string, title: string) { return !!this.entries.get(id)?.lowerText.includes(title); }
}
