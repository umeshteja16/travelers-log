import { describe, expect, it } from 'vitest';
import { createSearchIndex, JournalIndex, rankNotes, currentSearchIds } from './search';

describe('search index', () => {
  it('finds titles, body text, tags, headings, and PDF filenames', () => {
    const index = createSearchIndex([
      { id: 'a', title: 'Roadmap', text: 'offline journal', tags: 'product', headings: 'Reliability', filename: '' },
      { id: 'b', title: 'Document', text: '', tags: '', headings: '', filename: 'boarding-pass.pdf' },
    ]);
    expect(index.search('reliability')[0].id).toBe('a');
    expect(index.search('boarding')[0].id).toBe('b');
  });
});

it('ignores old replies even when the user repeats the same query', () => {
  const result = { query: 'log', request: 1, ids: ['a'] };
  expect(currentSearchIds(result, 'travel', 1)).toEqual([]);
  expect(currentSearchIds(result, 'log', 3)).toEqual([]);
  expect(currentSearchIds(result, 'log', 1)).toEqual(['a']);
});

it('orders exact, title/tag and body matches while preserving index order within tiers', () => {
  const docs = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, title: ['Trip log', 'Other', 'Log', 'Notes', 'Journal'][i], tags: i === 3 ? ['log'] : [] }));
  expect(rankNotes(docs, ' LOG ', ['e', 'd', 'a', 'b', 'c']).map(note => note.id)).toEqual(['c', 'd', 'a', 'e', 'b']);
});


it('indexes links from loaded notes and updates only the changed entry', () => {
  const notes = ['a', 'b'].map(id => ({ id, title: id, type: 'md', tags: [], revision: 1 }));
  const bodies = new Map([['a', 'See [[b]]'], ['b', 'A destination']]);
  const index = new JournalIndex();
  const body = ({ id }: { id: string }) => bodies.get(id);
  expect(index.update(notes, body).docs).toHaveLength(2);
  expect(index.targets('a')).toEqual(['b']);
  bodies.set('a', 'See [[c]]');
  expect(index.update(notes, body).docs.map(doc => doc.id)).toEqual(['a']);
  expect(index.targets('a')).toEqual(['c']);
  expect(index.update(notes.slice(1), body).removed).toEqual(['a']);
});
