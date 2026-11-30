import { expiresAt, sharedAttachmentUrl, sharedPagePath, shareUrl } from './shareLinks';

describe('share links', () => {
  it('builds the paths of the shared page, its subpages and attachments', () => {
    expect(sharedPagePath('abc-_1')).toBe('/s/abc-_1');
    expect(sharedPagePath('abc-_1', 12)).toBe('/s/abc-_1/12');
    expect(shareUrl('abc-_1', 'https://hub.example')).toBe('https://hub.example/s/abc-_1');
    expect(sharedAttachmentUrl('abc-_1', 7)).toBe('/api/v1/public/shares/abc-_1/attachments/7');
  });

  it('turns an expiry choice into a time from now', () => {
    const now = Date.parse('2026-11-30T12:00:00Z');

    expect(expiresAt('never', now)).toBeNull();
    expect(expiresAt('1', now)).toBe('2026-12-01T12:00:00.000Z');
    expect(expiresAt('30', now)).toBe('2026-12-30T12:00:00.000Z');
  });
});
