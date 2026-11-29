import { filenameFromContentDisposition } from './contentDisposition';

describe('filenameFromContentDisposition', () => {
  it('prefers the UTF-8 name', () => {
    expect(
      filenameFromContentDisposition(
        `attachment; filename="Plan_.md"; filename*=UTF-8''Plan%20%E2%80%94%20%D0%BF%D0%BB%D0%B0%D0%BD.md`,
      ),
    ).toBe('Plan — план.md');
  });

  it('falls back to the plain name', () => {
    expect(filenameFromContentDisposition('attachment; filename="notes.md"')).toBe('notes.md');
    expect(filenameFromContentDisposition('attachment; filename=notes.md')).toBe('notes.md');
    expect(
      filenameFromContentDisposition(`attachment; filename="x.md"; filename*=UTF-8''%E0%A4%A`),
    ).toBe('x.md');
  });

  it('returns null without a name', () => {
    expect(filenameFromContentDisposition(null)).toBeNull();
    expect(filenameFromContentDisposition('inline')).toBeNull();
  });
});
