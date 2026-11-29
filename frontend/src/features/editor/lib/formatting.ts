/** Markdown formatting as pure text edits, so the CodeMirror commands stay thin and testable. */

export interface TextEdit {
  from: number;
  to: number;
  insert: string;
  /** Selection after the edit. */
  selection: { anchor: number; head: number };
}

/** Wrap the selection in `marker` (bold, italic), or unwrap it if it is already wrapped. */
export function toggleWrap(doc: string, from: number, to: number, marker: string): TextEdit {
  const size = marker.length;
  const before = doc.slice(from - size, from);
  const after = doc.slice(to, to + size);
  if (before === marker && after === marker) {
    return {
      from: from - size,
      to: to + size,
      insert: doc.slice(from, to),
      selection: { anchor: from - size, head: to - size },
    };
  }
  const selected = doc.slice(from, to);
  if (selected.length >= size * 2 && selected.startsWith(marker) && selected.endsWith(marker)) {
    const inner = selected.slice(size, -size);
    return { from, to, insert: inner, selection: { anchor: from, head: from + inner.length } };
  }
  return {
    from,
    to,
    insert: `${marker}${selected}${marker}`,
    selection: { anchor: from + size, head: to + size },
  };
}

/** Turn the selection into `[text](url)` and select `url` so it can be typed over. */
export function insertLink(doc: string, from: number, to: number): TextEdit {
  const text = doc.slice(from, to) || 'link text';
  const insert = `[${text}](url)`;
  const urlStart = from + text.length + 3;
  return { from, to, insert, selection: { anchor: urlStart, head: urlStart + 3 } };
}
