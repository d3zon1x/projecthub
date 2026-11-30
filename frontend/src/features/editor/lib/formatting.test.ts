import {
  insertBlock,
  insertLink,
  paddingAfter,
  paddingBefore,
  toggleBlockFormat,
  toggleCodeBlock,
  toggleWrap,
  type TextEdit,
} from './formatting';

function apply(doc: string, edit: TextEdit): string {
  return doc.slice(0, edit.from) + edit.insert + doc.slice(edit.to);
}

describe('toggleWrap', () => {
  it('wraps the selection and keeps it selected', () => {
    const edit = toggleWrap('make bold here', 5, 9, '**');

    expect(apply('make bold here', edit)).toBe('make **bold** here');
    expect(edit.selection).toEqual({ anchor: 7, head: 11 });
  });

  it('unwraps when the markers surround the selection', () => {
    const doc = 'make **bold** here';
    expect(apply(doc, toggleWrap(doc, 7, 11, '**'))).toBe('make bold here');
  });

  it('unwraps when the markers are part of the selection', () => {
    const doc = 'make _it_ so';
    expect(apply(doc, toggleWrap(doc, 5, 9, '_'))).toBe('make it so');
  });

  it('inserts an empty pair with the cursor inside when nothing is selected', () => {
    const edit = toggleWrap('ab', 1, 1, '**');

    expect(apply('ab', edit)).toBe('a****b');
    expect(edit.selection).toEqual({ anchor: 3, head: 3 });
  });
});

describe('insertLink', () => {
  it('uses the selection as text and selects the url placeholder', () => {
    const doc = 'see docs now';
    const edit = insertLink(doc, 4, 8);
    const result = apply(doc, edit);

    expect(result).toBe('see [docs](url) now');
    expect(result.slice(edit.selection.anchor, edit.selection.head)).toBe('url');
  });

  it('adds placeholder text without a selection', () => {
    expect(apply('', insertLink('', 0, 0))).toBe('[link text](url)');
  });
});

describe('toggleBlockFormat', () => {
  it('turns the selected lines into a numbered list and back', () => {
    const doc = 'Intro\nfirst\nsecond\nEnd';
    const from = doc.indexOf('irst');
    const to = doc.indexOf('second') + 3;

    const listed = toggleBlockFormat(doc, from, to, 'numbered');
    expect(listed).toMatchObject({ from: 6, to: 18, insert: '1. first\n2. second' });

    const next = `Intro\n${listed.insert}\nEnd`;
    expect(toggleBlockFormat(next, 7, 12, 'numbered').insert).toBe('first');
  });

  it('replaces another block prefix', () => {
    expect(toggleBlockFormat('- Setup', 3, 3, 'h2').insert).toBe('## Setup');
    expect(toggleBlockFormat('## Setup', 0, 0, 'h2').insert).toBe('Setup');
    expect(toggleBlockFormat('a\nb', 0, 3, 'quote').insert).toBe('> a\n> b');
  });
});

describe('toggleCodeBlock', () => {
  it('fences the selected lines and removes the fence again', () => {
    const fenced = toggleCodeBlock('run\nit', 0, 6);
    expect(fenced.insert).toBe('```\nrun\nit\n```');
    expect(toggleCodeBlock(fenced.insert, 0, fenced.insert.length).insert).toBe('run\nit');
  });
});

describe('paddingBefore and paddingAfter', () => {
  it('put inserted text on a paragraph of its own', () => {
    expect(paddingBefore('')).toBe('');
    expect(paddingBefore('Text')).toBe('\n\n');
    expect(paddingBefore('Text\n')).toBe('\n');
    expect(paddingBefore('Text\n\n')).toBe('');
    expect(paddingAfter('')).toBe('');
    expect(paddingAfter('Text')).toBe('\n\n');
    expect(paddingAfter('\nText')).toBe('\n');
    expect(paddingAfter('\n\nText')).toBe('');
  });
});

describe('insertBlock', () => {
  it('uses a blank line and selects the placeholder', () => {
    const doc = 'Intro\n\n\n\nOutro';
    const edit = insertBlock(doc, 7, 'h2');

    expect(apply(doc, edit)).toBe('Intro\n\n## Heading\n\nOutro');
    expect(apply(doc, edit).slice(edit.selection.anchor, edit.selection.head)).toBe('Heading');
  });

  it('goes after a line with text, with blank lines around it', () => {
    const doc = 'First line\nNext line';
    const edit = insertBlock(doc, 3, 'divider');

    expect(apply(doc, edit)).toBe('First line\n\n---\n\nNext line');
    expect(edit.selection.anchor).toBe(edit.selection.head);
  });

  it('inserts into an empty page without padding', () => {
    expect(apply('', insertBlock('', 0, 'quote'))).toBe('> Quote');
  });

  it('puts the cursor inside a new code block and selects a table header', () => {
    const code = insertBlock('', 0, 'code_block');
    expect(code.selection).toEqual({ anchor: 4, head: 4 });

    const table = insertBlock('', 0, 'table');
    expect(apply('', table).slice(table.selection.anchor, table.selection.head)).toBe('Column');
  });
});
