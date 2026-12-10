import { describe, expect, it } from 'vitest';
import { localDateKey, parseWikiLinks } from './note-utils';

describe('note utilities', () => {
  it('uses local calendar fields for daily note identity', () => expect(localDateKey(new Date(2025, 0, 2))).toBe('2025-01-02'));
  it('parses aliased and plain wiki links', () => expect(parseWikiLinks('[[Alpha]] [[Beta|B]]')).toEqual([
    { target: 'Alpha', label: 'Alpha', index: 0, length: 9 }, { target: 'Beta', label: 'B', index: 10, length: 10 },
  ]));
});
