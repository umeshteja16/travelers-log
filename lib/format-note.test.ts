import { describe, expect, it } from 'vitest';
import { Compartment, EditorState } from '@codemirror/state';
import { formatSelection } from './format-note';
import { headings } from './note-utils';
import { formattedDocument } from '../components/focus-editor';

describe('document editing', () => {
  it('switches formatted editing on and off without changing the Markdown or selection', () => {
    const text = '# Journal\r\n\r\n- [ ] **pack**\r\n\r\n```mermaid\r\ngraph TD\r\n A-->B\r\n```\r\n';
    const mode = new Compartment();
    let state = EditorState.create({ doc: text, selection: { anchor: 3, head: 7 }, extensions: [EditorState.lineSeparator.of('\r\n'), mode.of([])] });
    for (const next of [formattedDocument, [], formattedDocument, []]) {
      state = state.update({ effects: mode.reconfigure(next) }).state;
      expect(state.sliceDoc()).toBe(text);
      expect(state.selection.main.toJSON()).toEqual({ anchor: 3, head: 7 });
    }
  });
  it('wraps the selected words and prefixes each selected line', () => {
    const state = EditorState.create({ doc: 'one\ntwo\nthree', selection: { anchor: 4, head: 7 } });
    expect(state.update(formatSelection(state, 'Bold', '')).state.sliceDoc()).toBe('one\n**two**\nthree');
    const multiline = state.update({ selection: { anchor: 0, head: 7 } }).state;
    expect(multiline.update(formatSelection(multiline, 'Task', '')).state.sliceDoc()).toBe('- [ ] one\n- [ ] two\nthree');
  });
  it('gives duplicate headings distinct targets and skips fenced examples', () => {
    const items = headings('## Day\n\n```md\n# Example\n```\n\nDay\n---\n\n###### Day');
    expect(items.map(h => h.line)).toEqual([1, 7, 10]);
    expect(items.map(h => h.id)).toEqual(['day', 'day-2', 'day-3']);
  });
});
