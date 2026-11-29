import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';

/** A quiet CodeMirror theme built only from the design tokens. */
export const editorTheme = EditorView.theme(
  {
    '&': {
      height: '100%',
      backgroundColor: 'var(--ph-sidebar)',
      color: 'var(--ph-text)',
      fontSize: '13px',
    },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { fontFamily: 'var(--ph-font-mono)', lineHeight: '1.7' },
    '.cm-content': { padding: '24px 0 40vh', caretColor: 'var(--ph-accent)' },
    '.cm-line': { padding: '0 24px 0 12px' },
    '.cm-gutters': {
      backgroundColor: 'var(--ph-sidebar)',
      color: 'var(--ph-line-number)',
      borderRight: '1px solid var(--ph-border)',
      paddingLeft: '8px',
    },
    '&.cm-focused .cm-gutters': { borderRightColor: 'var(--ph-accent)' },
    '.cm-activeLine': { backgroundColor: 'var(--ph-hover)' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--ph-text-muted)' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--ph-accent)' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground':
      { backgroundColor: 'var(--ph-accent-soft)' },
    '.cm-placeholder': { color: 'var(--ph-text-faint)' },
  },
  { dark: true },
);

export const markdownHighlighting = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.heading, color: 'var(--ph-text-strong)', fontWeight: '600' },
    { tag: tags.strong, color: 'var(--ph-text-strong)', fontWeight: '600' },
    { tag: tags.emphasis, fontStyle: 'italic' },
    { tag: tags.strikethrough, textDecoration: 'line-through' },
    { tag: [tags.link, tags.url], color: 'var(--ph-accent)' },
    { tag: tags.monospace, color: 'var(--ph-success)' },
    { tag: tags.quote, color: 'var(--ph-text-muted)' },
    {
      tag: [tags.processingInstruction, tags.contentSeparator, tags.meta, tags.labelName],
      color: 'var(--ph-text-faint)',
    },
  ]),
);
