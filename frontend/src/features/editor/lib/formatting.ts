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

export type BlockFormat = 'h1' | 'h2' | 'h3' | 'bullet' | 'numbered' | 'quote';

const BLOCK_PREFIX = /^(?:#{1,6} |[-*+] |\d+[.)] |> )/;

function prefixFor(format: BlockFormat, index: number): string {
  switch (format) {
    case 'h1':
      return '# ';
    case 'h2':
      return '## ';
    case 'h3':
      return '### ';
    case 'bullet':
      return '- ';
    case 'numbered':
      return `${index + 1}. `;
    case 'quote':
      return '> ';
  }
}

function hasFormat(line: string, format: BlockFormat): boolean {
  return format === 'numbered' ? /^\d+[.)] /.test(line) : line.startsWith(prefixFor(format, 0));
}

/** The whole lines touched by the selection: the block that line formats apply to. */
function lineBlock(doc: string, from: number, to: number): { start: number; end: number } {
  const start = doc.lastIndexOf('\n', from - 1) + 1;
  const newline = doc.indexOf('\n', to);
  return { start, end: newline === -1 ? doc.length : newline };
}

/**
 * Make every selected line a heading, list item or quote. If all lines already have that format it is
 * removed instead; another block prefix on a line (say, a bullet turned into a heading) is replaced.
 */
export function toggleBlockFormat(
  doc: string,
  from: number,
  to: number,
  format: BlockFormat,
): TextEdit {
  const { start, end } = lineBlock(doc, from, to);
  const lines = doc.slice(start, end).split('\n');
  const remove = lines.every((line) => hasFormat(line, format));
  const insert = lines
    .map((line, index) => {
      const bare = line.replace(BLOCK_PREFIX, '');
      return remove ? bare : `${prefixFor(format, index)}${bare}`;
    })
    .join('\n');
  return {
    from: start,
    to: end,
    insert,
    selection: { anchor: start, head: start + insert.length },
  };
}

/** Put the selected lines in a fenced code block, or take them out of one. */
export function toggleCodeBlock(doc: string, from: number, to: number): TextEdit {
  const { start, end } = lineBlock(doc, from, to);
  const block = doc.slice(start, end);
  const lines = block.split('\n');
  const fenced =
    lines.length >= 2 && (lines[0] ?? '').startsWith('```') && /^```\s*$/.test(lines.at(-1) ?? '');
  const insert = fenced ? lines.slice(1, -1).join('\n') : `\`\`\`\n${block}\n\`\`\``;
  return {
    from: start,
    to: end,
    insert,
    selection: { anchor: start, head: start + insert.length },
  };
}
