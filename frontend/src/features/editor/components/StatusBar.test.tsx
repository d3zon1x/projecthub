import { act, render, screen } from '@testing-library/react';

import type * as stats from '../lib/stats';
import { countWords } from '../lib/stats';
import { StatusBar } from './StatusBar';

vi.mock('../lib/stats', async (importOriginal) => {
  const original = await importOriginal<typeof stats>();
  return { ...original, countWords: vi.fn(original.countWords) };
});

const state = {
  status: 'saved' as const,
  revision: 4,
  savedAt: Date.parse('2026-11-30T10:00:00Z'),
  conflictRevision: null,
  error: null,
};

describe('StatusBar', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2026-11-30T10:00:05Z') });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('updates "Saved … ago" every second without counting the words again', () => {
    render(<StatusBar state={state} content="One two three" cursor={{ line: 1, column: 4 }} />);
    expect(screen.getByText(/Saved 5s ago · revision 4 · 3 words/)).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(screen.getByText(/Saved 8s ago/)).toBeInTheDocument();
    expect(countWords).toHaveBeenCalledTimes(1);
  });
});
