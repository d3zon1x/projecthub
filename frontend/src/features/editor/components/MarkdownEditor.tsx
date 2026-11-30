import { defaultKeymap, history, historyKeymap, isolateHistory } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorState, Prec, StateEffect, StateField } from '@codemirror/state';
import {
  drawSelection,
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  placeholder,
} from '@codemirror/view';
import { useEffect, useEffectEvent, useImperativeHandle, useRef, type Ref } from 'react';

import { editorTheme, markdownHighlighting } from '../lib/codemirrorTheme';
import {
  insertLink,
  toggleBlockFormat,
  toggleCodeBlock,
  toggleWrap,
  type BlockFormat,
  type TextEdit,
} from '../lib/formatting';
import { scrollRatio, scrollTopForRatio } from '../lib/scrollSync';

export interface CursorPosition {
  line: number;
  column: number;
}

export interface TextRange {
  from: number;
  to: number;
}

/** A point on screen (viewport coordinates) to open a menu or toolbar at. */
export interface ScreenPoint {
  x: number;
  y: number;
}

export type FormatCommand = 'bold' | 'italic' | 'code' | 'link' | 'code_block' | BlockFormat;

/** What the page editor can do with the CodeMirror instance. */
export interface EditorHandle {
  setValue: (value: string) => void;
  focus: () => void;
  scrollToRatio: (ratio: number) => void;
  /** Insert text at `at` (default: replace the selection) and return the position after it. */
  insertText: (text: string, at?: number) => number;
  /** Replace the first occurrence of `search`; returns whether it was found. */
  replaceText: (search: string, replacement: string) => boolean;
  getSelection: () => TextRange & { text: string };
  getText: (from: number, to: number) => string;
  getLength: () => number;
  /** Replace a range as one undo step of its own, and select the new text. */
  replaceRange: (from: number, to: number, text: string) => void;
  applyFormat: (command: FormatCommand) => void;
  /** Remember a range that follows later edits (the text an AI result will replace); `null` forgets it. */
  trackRange: (range: TextRange | null) => void;
  /** The tracked range as it is now, after any edits made since. */
  trackedRange: () => TextRange | null;
}

interface MarkdownEditorProps {
  initialValue: string;
  onChange: (value: string) => void;
  onCursorChange: (position: CursorPosition) => void;
  onScroll?: (ratio: number) => void;
  /** Files pasted or dropped into the editor, with the document position they belong at. */
  onFiles?: (files: File[], position: number) => void;
  /** Right-click on selected text (without Shift) or Ctrl/Cmd+J: open the selection menu here. */
  onSelectionMenu?: (point: ScreenPoint) => void;
  /** Where to show the floating selection toolbar, or `null` to hide it. */
  onSelectionToolbar?: (point: ScreenPoint | null) => void;
  /** Enter on a line that contains only `/ai`; return `false` to let Enter insert a new line. */
  onAiLine?: (position: number) => boolean;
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

function runFormat(view: EditorView, command: FormatCommand): boolean {
  switch (command) {
    case 'bold':
      return applyEdit(view, (doc, from, to) => toggleWrap(doc, from, to, '**'));
    case 'italic':
      return applyEdit(view, (doc, from, to) => toggleWrap(doc, from, to, '_'));
    case 'code':
      return applyEdit(view, (doc, from, to) => toggleWrap(doc, from, to, '`'));
    case 'link':
      return applyEdit(view, insertLink);
    case 'code_block':
      return applyEdit(view, toggleCodeBlock);
    default:
      return applyEdit(view, (doc, from, to) => toggleBlockFormat(doc, from, to, command));
  }
}

const setTrackedRange = StateEffect.define<TextRange | null>();

/**
 * A range that moves with edits, so a result computed for some text (an AI answer) can still be put
 * in the right place after the user kept typing elsewhere. Text typed at its edges stays outside.
 */
const trackedRangeField = StateField.define<TextRange | null>({
  create: () => null,
  update(range, transaction) {
    for (const effect of transaction.effects) if (effect.is(setTrackedRange)) return effect.value;
    if (!range || !transaction.docChanged) return range;
    const from = transaction.changes.mapPos(range.from, 1);
    return { from, to: Math.max(from, transaction.changes.mapPos(range.to, -1)) };
  },
});

/** Screen position just below the start of the selection, or the editor's corner if it is not laid out. */
function selectionPoint(view: EditorView): ScreenPoint {
  const coords = view.coordsAtPos(view.state.selection.main.from);
  if (coords) return { x: coords.left, y: coords.bottom };
  const box = view.contentDOM.getBoundingClientRect();
  return { x: box.left, y: box.top };
}

/** Ctrl+K is the search palette, so links use Ctrl+Shift+K. */
const formattingKeymap = [
  { key: 'Mod-b', run: (view: EditorView) => runFormat(view, 'bold') },
  { key: 'Mod-i', run: (view: EditorView) => runFormat(view, 'italic') },
  { key: 'Mod-Shift-k', run: (view: EditorView) => runFormat(view, 'link') },
];

export function MarkdownEditor({
  initialValue,
  onChange,
  onCursorChange,
  onScroll,
  onFiles,
  onSelectionMenu,
  onSelectionToolbar,
  onAiLine,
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
  const emitFiles = useEffectEvent((files: File[], position: number) => {
    onFiles?.(files, position);
  });
  const emitSelectionMenu = useEffectEvent((point: ScreenPoint) => {
    onSelectionMenu?.(point);
  });
  const emitSelectionToolbar = useEffectEvent((point: ScreenPoint | null) => {
    onSelectionToolbar?.(point);
  });
  const emitAiLine = useEffectEvent((position: number) => onAiLine?.(position) ?? false);
  const initialValueRef = useRef(initialValue);

  useEffect(() => {
    const parent = containerRef.current;
    if (!parent) return;

    /** The toolbar waits until a mouse selection is finished, and hides when the editor loses focus. */
    let pointerDown = false;
    const toolbarMeasure = {};
    const measureToolbar = (view: EditorView) => {
      view.requestMeasure({
        key: toolbarMeasure,
        read: (current) =>
          current.hasFocus && !pointerDown && !current.state.selection.main.empty
            ? selectionPoint(current)
            : null,
        write: (point) => {
          emitSelectionToolbar(point);
        },
      });
    };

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
          trackedRangeField,
          Prec.high(
            keymap.of([
              {
                key: 'Mod-j',
                run: (view) => {
                  emitSelectionMenu(selectionPoint(view));
                  return true;
                },
              },
              {
                key: 'Enter',
                run: (view) => {
                  const { main } = view.state.selection;
                  const line = view.state.doc.lineAt(main.head);
                  if (!main.empty || line.text.trim() !== '/ai') return false;
                  if (!emitAiLine(line.from)) return false;
                  view.dispatch({ changes: { from: line.from, to: line.to, insert: '' } });
                  return true;
                },
              },
            ]),
          ),
          keymap.of([...formattingKeymap, ...historyKeymap, ...defaultKeymap]),
          EditorView.domEventHandlers({
            contextmenu: (event, view) => {
              // Shift+right-click and right-click without a selection keep the browser's own menu.
              if (event.shiftKey || view.state.selection.main.empty) return false;
              event.preventDefault();
              emitSelectionMenu({ x: event.clientX, y: event.clientY });
              return true;
            },
            mousedown: () => {
              pointerDown = true;
              emitSelectionToolbar(null);
              return false;
            },
            paste: (event, view) => {
              const files = [...(event.clipboardData?.files ?? [])];
              if (files.length === 0) return false;
              event.preventDefault();
              emitFiles(files, view.state.selection.main.head);
              return true;
            },
            drop: (event, view) => {
              const files = [...(event.dataTransfer?.files ?? [])];
              if (files.length === 0) return false;
              event.preventDefault();
              const position = view.posAtCoords({ x: event.clientX, y: event.clientY });
              emitFiles(files, position ?? view.state.selection.main.head);
              return true;
            },
          }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) emitChange(update.state.doc.toString());
            if (update.selectionSet || update.docChanged) reportCursor(update.state);
            if (update.selectionSet || update.focusChanged) measureToolbar(update.view);
          }),
        ],
      }),
    });
    viewRef.current = view;
    reportCursor(view.state);

    const handlePointerUp = () => {
      if (!pointerDown) return;
      pointerDown = false;
      measureToolbar(view);
    };
    document.addEventListener('mouseup', handlePointerUp);

    const handleScroll = () => {
      emitSelectionToolbar(null);
      if (syncingScroll.current) {
        syncingScroll.current = false;
        return;
      }
      emitScroll(scrollRatio(view.scrollDOM));
    };
    view.scrollDOM.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      view.scrollDOM.removeEventListener('scroll', handleScroll);
      document.removeEventListener('mouseup', handlePointerUp);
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
      insertText: (text, at) => {
        const view = viewRef.current;
        if (!view) return 0;
        const { from, to } = at === undefined ? view.state.selection.main : { from: at, to: at };
        view.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length },
          scrollIntoView: true,
        });
        return from + text.length;
      },
      replaceText: (search, replacement) => {
        const view = viewRef.current;
        if (!view) return false;
        const from = view.state.doc.toString().indexOf(search);
        if (from === -1) return false;
        view.dispatch({ changes: { from, to: from + search.length, insert: replacement } });
        return true;
      },
      getSelection: () => {
        const view = viewRef.current;
        if (!view) return { from: 0, to: 0, text: '' };
        const { from, to } = view.state.selection.main;
        return { from, to, text: view.state.sliceDoc(from, to) };
      },
      getText: (from, to) => viewRef.current?.state.sliceDoc(from, to) ?? '',
      getLength: () => viewRef.current?.state.doc.length ?? 0,
      replaceRange: (from, to, text) => {
        viewRef.current?.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from, head: from + text.length },
          annotations: isolateHistory.of('full'),
          userEvent: 'input.replace',
          scrollIntoView: true,
        });
      },
      applyFormat: (command) => {
        const view = viewRef.current;
        if (!view) return;
        runFormat(view, command);
        view.focus();
      },
      trackRange: (range) => {
        viewRef.current?.dispatch({ effects: setTrackedRange.of(range) });
      },
      trackedRange: () => viewRef.current?.state.field(trackedRangeField) ?? null,
    }),
    [],
  );

  return <div ref={containerRef} className="h-full min-h-0" />;
}
