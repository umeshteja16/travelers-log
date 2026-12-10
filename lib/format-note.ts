import { Text, type EditorState } from '@codemirror/state';

const prefixes: Record<string, string> = { Heading: '# ', List: '- ', Task: '- [ ] ', Quote: '> ' };
const wrappers: Record<string, [string, string, string]> = {
  Bold: ['**', '**', 'bold'], Italic: ['*', '*', 'emphasis'], Code: ['`', '`', 'code'],
  Link: ['[', '](https://)', 'label'], 'Wiki link': ['[[', ']]', 'Note title'],
};
export function formatSelection(state: EditorState, command: string, date: string) {
  const { from, to } = state.selection.main;
  const selected = state.doc.sliceString(from, to);
  if (command in prefixes) {
    const start = state.doc.lineAt(from).from;
    const end = state.doc.lineAt(Math.max(from, to - 1)).to;
    const insert = state.doc.sliceString(start, end).split('\n').map(line => prefixes[command] + line).join('\n');
    return { changes: { from: start, to: end, insert: Text.of(insert.split('\n')) }, selection: { anchor: from + prefixes[command].length, head: to + insert.length - (end - start) } };
  }
  const [before, after, placeholder] = wrappers[command] || ['', '', command === 'Date' ? date : '```mermaid\ngraph TD\n  A-->B\n```'];
  const content = command in wrappers ? selected || placeholder : placeholder;
  const insert = before + content + after;
  const anchor = from + before.length;
  return { changes: { from, to, insert: Text.of(insert.split('\n')) }, selection: { anchor: command in wrappers ? anchor : from + insert.length, head: anchor + content.length } };
}
