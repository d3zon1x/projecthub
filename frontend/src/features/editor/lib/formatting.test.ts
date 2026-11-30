import {
  insertLink,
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
