import { StateEffect, StateField, type EditorState, type Range } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { createRoot, type Root } from 'react-dom/client';
import { documentParser } from '@/lib/note-utils';
import MarkdownView from './MarkdownView';

const editBlock = StateEffect.define<number | null>();
const expanded = StateField.define<number | null>({
  create: () => null,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(editBlock)) return effect.value;
    return value === null ? null : tr.changes.mapPos(value);
  },
});

class Bullet extends WidgetType {
  eq() { return true; }
  toDOM() {
    const marker = document.createElement('span');
    marker.textContent = '•';
    marker.setAttribute('aria-hidden', 'true');
    return marker;
  }
}

class TaskBox extends WidgetType {
  constructor(readonly checked: boolean) { super(); }
  eq(other: TaskBox) { return this.checked === other.checked; }
  toDOM(view: EditorView) {
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = this.checked;
    box.setAttribute('aria-label', 'Mark task ' + (this.checked ? 'incomplete' : 'complete'));
    box.onchange = () => {
      const from = view.posAtDOM(box);
      view.dispatch({ changes: { from, to: from + 3, insert: box.checked ? '[x]' : '[ ]' } });
    };
    return box;
  }
}

const previewRoots = new WeakMap<HTMLElement, Root>();

class BlockPreview extends WidgetType {
  constructor(readonly source: string, readonly opened: boolean) { super(); }
  eq(other: BlockPreview) { return this.source === other.source && this.opened === other.opened; }
  toDOM(view: EditorView) {
    const host = document.createElement('div');
    host.className = 'tl-block-preview';
    const root = createRoot(host);
    previewRoots.set(host, root);
    root.render(<>{!this.opened && <MarkdownView body={this.source} />}
      <button type="button" onClick={() => {
        const from = view.posAtDOM(host);
        view.dispatch({ effects: editBlock.of(this.opened ? null : from), selection: { anchor: from } });
        view.focus();
      }}>{this.opened ? 'Show preview' : 'Edit source'}</button></>);
    return host;
  }
  destroy(dom: HTMLElement) {
    const root = previewRoots.get(dom);
    queueMicrotask(() => root?.unmount());
  }
}

function decorate(state: EditorState) {
  const spans: Range<Decoration>[] = [];
  const source = state.doc.toString();
  const hide = (from: number, to: number) => { if (to > from) spans.push(Decoration.replace({}).range(from, to)); };
  const mark = (from: number, to: number, className: string) => spans.push(Decoration.mark({ class: className }).range(from, to));
  documentParser.parse(source).iterate({ enter(node) {
    const { name, from, to } = node;
    const heading = /^(?:ATX|Setext)Heading([1-6])$/.exec(name);
    if (heading) spans.push(Decoration.line({ class: 'focus-h' + heading[1] }).range(state.doc.lineAt(from).from));
    if (name === 'HeaderMark' || name === 'QuoteMark') hide(from, to + Number(source[to] === ' '));
    if (name === 'QuoteMark') spans.push(Decoration.line({ class: 'focus-quote' }).range(state.doc.lineAt(from).from));
    if (name === 'StrongEmphasis' || name === 'Emphasis' || name === 'InlineCode' || name === 'Link') mark(from, to, 'focus-' + name);
    if (name === 'EmphasisMark' || name === 'CodeMark') hide(from, to);
    if (name === 'Link') {
      const closing = node.node.getChildren('LinkMark')[1];
      const wiki = source[from - 1] === '[' && source[to] === ']';
      if (closing && wiki) {
        const separator = source.indexOf('|', from + 1);
        hide(from - 1, separator > from && separator < closing.from ? separator + 1 : from + 1);
        hide(closing.from, to + 1);
      } else if (closing && node.node.getChild('URL')) {
        hide(from, from + 1); hide(closing.from, to);
      }
    }
    if (name === 'ListMark' && node.node.parent?.parent?.name === 'BulletList') {
      if (node.node.parent.getChild('Task')) hide(from, to + Number(source[to] === ' '));
      else spans.push(Decoration.replace({ widget: new Bullet() }).range(from, to));
    }
    if (name === 'TaskMarker') spans.push(Decoration.replace({ widget: new TaskBox(/x/i.test(source.slice(from, to))) }).range(from, to));
    if (name === 'FencedCode' || name === 'Table' || name === 'CodeBlock') {
      const opened = state.field(expanded) === from;
      const widget = new BlockPreview(source.slice(from, to), opened);
      spans.push(opened ? Decoration.widget({ widget, block: true, side: -1 }).range(from) : Decoration.replace({ widget, block: true }).range(from, to));
      return false;
    }
  } });
  return Decoration.set(spans, true);
}

const decorations = StateField.define({
  create: decorate,
  update(value, tr) { return tr.docChanged || tr.effects.some(e => e.is(editBlock)) ? decorate(tr.state) : value; },
  provide: field => EditorView.decorations.from(field),
});
export const formattedDocument = [expanded, decorations, EditorView.lineWrapping,
  EditorView.atomicRanges.of(view => view.state.field(decorations).update({ filter: (_from, _to, decoration) => !decoration.spec.class }))];
