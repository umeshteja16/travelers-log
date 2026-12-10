/// <reference lib="webworker" />
import { createSearchIndex, type SearchDocument } from './search';
const index = createSearchIndex();

self.onmessage = (event: MessageEvent<{ type: 'index'; docs: SearchDocument[]; removed: string[] } | { type: 'search'; query: string; request: number }>) => {
  if (event.data.type === 'index') {
    for (const id of event.data.removed) if (index.has(id)) index.discard(id);
    for (const doc of event.data.docs) {
      if (index.has(doc.id)) index.replace(doc);
      else index.add(doc);
    }
  } else {
    const { query, request } = event.data;
    const matches = query.trim() ? index.search(query) : [];
    const metadata: string[] = [];
    const body: string[] = [];
    for (const result of matches) {
      const fields = Object.values(result.match).flat();
      const group = fields.includes('title') || fields.includes('tags') ? metadata : body;
      group.push(String(result.id));
    }
    self.postMessage({ type: 'results', request, query, ids: [...metadata, ...body] });
  }
};

export {};
