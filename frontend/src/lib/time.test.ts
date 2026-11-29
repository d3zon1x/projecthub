import { formatRelativeTime } from './time';

const now = Date.parse('2026-11-29T12:00:00Z');

describe('formatRelativeTime', () => {
  it.each([
    ['2026-11-29T11:59:30Z', 'just now'],
    ['2026-11-29T11:55:00Z', '5 minutes ago'],
    ['2026-11-29T09:00:00Z', '3 hours ago'],
    ['2026-11-28T11:00:00Z', 'yesterday'],
    ['2026-11-25T12:00:00Z', '4 days ago'],
    ['2026-10-01T12:00:00Z', 'Oct 1, 2026'],
  ])('formats %s as %j', (iso, expected) => {
    expect(formatRelativeTime(iso, now)).toBe(expected);
  });
});
