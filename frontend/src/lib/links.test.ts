import { isExternalLink } from './links';

const origin = 'http://localhost:5173';

describe('isExternalLink', () => {
  it.each([
    'https://example.com/docs',
    'HTTPS://EXAMPLE.COM',
    'http://example.com',
    '//evil.example/path',
    '/\\evil.example/path',
    'https://localhost:5174/other-port',
  ])('treats %j as external', (href) => {
    expect(isExternalLink(href, origin)).toBe(true);
  });

  it.each([
    '/projects/1/pages/2',
    'pages/2',
    '#user-content-fn-1',
    'http://localhost:5173/projects/1',
    'mailto:team@example.com',
    'tel:+380000000000',
    '',
    undefined,
  ])('does not treat %j as external', (href) => {
    expect(isExternalLink(href, origin)).toBe(false);
  });
});
