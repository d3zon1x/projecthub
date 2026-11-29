import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorState } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder,
  type Command,
} from '@codemirror/view';
import { useEffect, useEffectEvent, useImperativeHandle, useRef, type Ref } from 'react';

import { editorTheme, markdownHighlighting } from '../lib/codemirrorTheme';
import { insertLink, toggleWrap, type TextEdit } from '../lib/formatting';
import { scrollRatio, scrollTopForRatio } from '../lib/scrollSync';

export interface CursorPosition {
  line: number;
  column: number;
}

/** What the page editor can do with the CodeMirror instance. */
export interface EditorHandle {
  setValue: (value: string) => void;
  focus: () => void;
  scrollToRatio: (ratio: number) => void;
}

interface MarkdownEditorProps {
  initialValue: string;
  onChange: (value: string) => void;
  onCursorChange: (position: CursorPosition) => void;
  onScroll?: (ratio: number) => void;
  ref?: Ref<EditorHandle>;
}

function applyEdit(view: EditorView, edit: (doc: string, from: number, to: number) => TextEdit) {
  const { from, to } = view.state.selection.main;
  const change = edit(view.state.doc.toString(), from, to);
  view.dispatch({
    changes: { from: change.from, to: change.to, insert: change.insert },
    selection: change.selection,
    scrollIntoView: true,
  });
  return true;
}

const wrapWith =
  (marker: string): Command =>
  (view) =>
    applyEdit(view, (doc, from, to) => toggleWrap(doc, from, to, marker));

/** Ctrl+K is the search palette, so links use Ctrl+Shift+K. */
const formattingKeymap = [
  { key: 'Mod-b', run: wrapWith('**') },
  { key: 'Mod-i', run: wrapWith('_') },
  { key: 'Mod-Shift-k', run: (view: EditorView) => applyEdit(view, insertLink) },
];

export function MarkdownEditor({
  initialValue,
  onChange,
  onCursorChange,
  onScroll,
  ref,
}: MarkdownEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  /** Set while the editor scrolls because the preview did, so the two do not chase each other. */
  const syncingScroll = useRef(false);
  const emitChange = useEffectEvent(onChange);
  const emitCursor = useEffectEvent(onCursorChange);
  const emitScroll = useEffectEvent((ratio: number) => {
    onScroll?.(ratio);
  });
  const initialValueRef = useRef(initialValue);

  useEffect(() => {
    const parent = containerRef.current;
    if (!parent) return;

    const reportCursor = (state: EditorState) => {
      const head = state.selection.main.head;
      const line = state.doc.lineAt(head);
      emitCursor({ line: line.number, column: head - line.from + 1 });
    };

    const view = new EditorView({
      parent,
      state: EditorState.create({
        doc: initialValueRef.current,
        extensions: [
          lineNumbers(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          history(),
          drawSelection(),
          EditorView.lineWrapping,
          markdown({ base: markdownLanguage }),
          markdownHighlighting,
          editorTheme,
          placeholder('Start writing in Markdown…'),
          EditorView.contentAttributes.of({ 'aria-label': 'Markdown source' }),
          keymap.of([...formattingKeymap, ...historyKeymap, ...defaultKeymap]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) emitChange(update.state.doc.toString());
            if (update.selectionSet || update.docChanged) reportCursor(update.state);
          }),
        ],
      }),
    });
    viewRef.current = view;
    reportCursor(view.state);

    const handleScroll = () => {
      if (syncingScroll.current) {
        syncingScroll.current = false;
        return;
      }
      emitScroll(scrollRatio(view.scrollDOM));
    };
    view.scrollDOM.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      view.scrollDOM.removeEventListener('scroll', handleScroll);
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      setValue: (value) => {
        const view = viewRef.current;
        if (!view || view.state.doc.toString() === value) return;
        view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: value } });
      },
      focus: () => {
        viewRef.current?.focus();
      },
      scrollToRatio: (ratio) => {
        const scroller = viewRef.current?.scrollDOM;
        if (!scroller) return;
        const top = scrollTopForRatio(scroller, ratio);
        if (Math.abs(scroller.scrollTop - top) < 1) return;
        syncingScroll.current = true;
        scroller.scrollTop = top;
      },
    }),
    [],
  );

  return <div ref={containerRef} className="h-full min-h-0" />;
}
