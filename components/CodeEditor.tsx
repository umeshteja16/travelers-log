'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';
import { basicSetup } from 'codemirror';
import { markdown } from '@codemirror/lang-markdown';
import { Annotation, Compartment, EditorState, Transaction } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { formattedDocument } from './focus-editor';

export interface EditorPosition { anchor: number; head: number; top: number }
interface Props {
  value: string; focus: boolean; spellcheck: boolean;
  editorRef: RefObject<EditorView | null>; positions: Map<string, EditorPosition>; noteId: string;
  onChange: (value: string) => void; onCursor: (line: number, column: number) => void;
}
const appearance = new Compartment();
const wrapping = new Compartment();
const spelling = new Compartment();
const external = Annotation.define<boolean>();
const attributes = (enabled: boolean) => EditorView.contentAttributes.of({ spellcheck: String(enabled), 'aria-label': 'Note body' });

export default function CodeEditor({ value, focus, spellcheck, editorRef, positions, noteId, onChange, onCursor }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const callbacks = useRef({ onChange, onCursor });
  callbacks.current = { onChange, onCursor };

  useLayoutEffect(() => {
    const saved = positions.get(noteId);
    const phone = window.matchMedia('(max-width: 960px)');
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({ doc: value, extensions: [
        basicSetup, markdown(), keymap.of([indentWithTab]), placeholder('Write your note…'),
        wrapping.of(phone.matches ? EditorView.lineWrapping : []),
        ...(value.includes('\r\n') ? [EditorState.lineSeparator.of('\r\n')] : []),
        spelling.of(attributes(spellcheck)), appearance.of(focus ? formattedDocument : []),
        EditorView.updateListener.of(update => {
          if (update.docChanged && !update.transactions.some(tr => tr.annotation(external))) callbacks.current.onChange(update.state.sliceDoc());
          if (update.selectionSet || update.docChanged) {
            const head = update.state.selection.main.head;
            const line = update.state.doc.lineAt(head);
            callbacks.current.onCursor(line.number, head - line.from + 1);
          }
        }),
      ] }),
    });
    editorRef.current = editor;
    const updateWrapping = () => editor.dispatch({ effects: wrapping.reconfigure(phone.matches ? EditorView.lineWrapping : []) });
    phone.addEventListener('change', updateWrapping);
    if (saved) {
      const end = editor.state.doc.length;
      editor.dispatch({ selection: { anchor: Math.min(saved.anchor, end), head: Math.min(saved.head, end) } });
      editor.scrollDOM.scrollTop = saved.top;
    }
    return () => {
      phone.removeEventListener('change', updateWrapping);
      const { anchor, head } = editor.state.selection.main;
      positions.set(noteId, { anchor, head, top: editor.scrollDOM.scrollTop });
      editor.destroy(); editorRef.current = null;
    };
  }, [noteId]);

  useLayoutEffect(() => { editorRef.current?.dispatch({ effects: spelling.reconfigure(attributes(spellcheck)) }); }, [spellcheck]);
  useLayoutEffect(() => { editorRef.current?.dispatch({ effects: appearance.reconfigure(focus ? formattedDocument : []) }); }, [focus]);
  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (editor && editor.state.sliceDoc() !== value) editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: value },
      annotations: [external.of(true), Transaction.addToHistory.of(false)],
    });
  }, [value]);
  return <div ref={host} className="tl-code-editor" />;
}
