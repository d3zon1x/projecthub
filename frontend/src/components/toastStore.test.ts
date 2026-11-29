import { getToasts, subscribeToToasts, toast } from './toastStore';

describe('toast store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    getToasts().forEach((item) => {
      toast.dismiss(item.id);
    });
    vi.useRealTimers();
  });

  it('notifies subscribers and removes a toast after its duration', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeToToasts(listener);

    toast.error('Upload failed');

    expect(getToasts()).toEqual([
      expect.objectContaining({ tone: 'error', message: 'Upload failed' }),
    ]);
    expect(listener).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(4000);

    expect(getToasts()).toEqual([]);
    unsubscribe();
  });

  it('dismisses a single toast and keeps the others', () => {
    toast.success('Saved');
    toast.success('Copied');
    const [first] = getToasts();

    toast.dismiss(first?.id ?? 0);

    expect(getToasts().map((item) => item.message)).toEqual(['Copied']);
  });
});
