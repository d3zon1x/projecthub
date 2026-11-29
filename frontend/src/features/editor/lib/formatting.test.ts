import { insertLink, toggleWrap, type TextEdit } from './formatting';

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
