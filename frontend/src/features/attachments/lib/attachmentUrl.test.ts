import { attachmentIdFromUrl, attachmentUrl } from './attachmentUrl';

const origin = 'http://localhost:5173';

describe('attachmentIdFromUrl', () => {
  it('recognises relative and same-origin attachment URLs', () => {
    expect(attachmentIdFromUrl(attachmentUrl(12), origin)).toBe(12);
    expect(attachmentIdFromUrl(`${origin}/api/v1/attachments/7`, origin)).toBe(7);
  });

  it.each([
    undefined,
    '',
    'https://evil.example/api/v1/attachments/7',
    '/api/v1/attachments/0',
    '/api/v1/attachments/7/extra',
    '/api/v1/attachments/7?download=1',
    '/api/v1/pages/7',
    'javascript:alert(1)',
  ])('ignores %j', (url) => {
    expect(attachmentIdFromUrl(url, origin)).toBeNull();
  });
});
