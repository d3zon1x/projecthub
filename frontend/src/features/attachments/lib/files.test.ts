import { attachmentMarkdown, formatBytes, prepareUpload } from './files';

describe('prepareUpload', () => {
  it('declares the type the backend expects for the extension', () => {
    const markdown = prepareUpload(new File(['# hi'], 'notes.MD', { type: '' }));
    const image = new File(['x'], 'shot.png', { type: 'image/png' });

    expect(markdown?.type).toBe('text/markdown');
    expect(markdown?.name).toBe('notes.MD');
    expect(prepareUpload(image)).toBe(image);
  });

  it('rejects extensions the backend does not accept', () => {
    expect(prepareUpload(new File(['x'], 'setup.exe'))).toBeNull();
    expect(prepareUpload(new File(['x'], 'archive'))).toBeNull();
  });
});

describe('attachmentMarkdown', () => {
  it('embeds images and links other files', () => {
    expect(attachmentMarkdown({ filename: 'chart.png', content_type: 'image/png' }, '/a/1')).toBe(
      '![chart.png](/a/1)',
    );
    expect(
      attachmentMarkdown({ filename: 'spec.pdf', content_type: 'application/pdf' }, '/a/2'),
    ).toBe('[spec.pdf](/a/2)');
  });

  it('escapes brackets in file names', () => {
    expect(attachmentMarkdown({ filename: 'a]b[c.txt', content_type: 'text/plain' }, '/a/3')).toBe(
      '[a\\]b\\[c.txt](/a/3)',
    );
  });
});

describe('formatBytes', () => {
  it.each([
    [820, '820 B'],
    [14_540, '14.2 KB'],
    [3_250_000, '3.1 MB'],
  ])('formats %d', (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });
});
