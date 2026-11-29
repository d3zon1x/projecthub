import { scrollRatio, scrollTopForRatio } from './scrollSync';

describe('scroll sync', () => {
  it('maps positions proportionally between panes of different length', () => {
    const source = { scrollTop: 250, scrollHeight: 1100, clientHeight: 600 };
    const preview = { scrollHeight: 2600, clientHeight: 600 };

    expect(scrollRatio(source)).toBe(0.5);
    expect(scrollTopForRatio(preview, scrollRatio(source))).toBe(1000);
  });

  it('treats panes without overflow as being at the top', () => {
    expect(scrollRatio({ scrollTop: 0, scrollHeight: 400, clientHeight: 600 })).toBe(0);
    expect(scrollTopForRatio({ scrollHeight: 400, clientHeight: 600 }, 0.7)).toBe(0);
  });
});
