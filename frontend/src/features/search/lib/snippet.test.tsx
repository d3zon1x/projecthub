import { render } from '@testing-library/react';

import { Snippet } from '../components/Snippet';
import { parseSnippet } from './snippet';

describe('parseSnippet', () => {
  it('splits highlighted matches from plain text', () => {
    expect(parseSnippet('run **docker** compose with **docker**')).toEqual([
      { text: 'run ', highlight: false },
      { text: 'docker', highlight: true },
      { text: ' compose with ', highlight: false },
      { text: 'docker', highlight: true },
    ]);
  });

  it('returns plain text when there are no markers', () => {
    expect(parseSnippet('nothing to see')).toEqual([{ text: 'nothing to see', highlight: false }]);
    expect(parseSnippet('')).toEqual([]);
  });

  it('keeps an unclosed marker as literal text', () => {
    expect(parseSnippet('a **match** and ** dangling')).toEqual([
      { text: 'a ', highlight: false },
      { text: 'match', highlight: true },
      { text: ' and ** dangling', highlight: false },
    ]);
  });

  it('drops empty highlights', () => {
    expect(parseSnippet('x****y')).toEqual([{ text: 'xy', highlight: false }]);
  });
});

describe('Snippet rendering of hostile input', () => {
  it.each([
    '<script>alert(1)</script> **match**',
    '**<img src=x onerror=alert(1)>**',
    '<b>bold</b> <a href="javascript:alert(1)">x</a>',
    '**</mark><script>alert(1)</script><mark>**',
  ])('renders %j as text only', (snippet) => {
    const { container } = render(<Snippet text={snippet} />);

    expect(container.querySelector('script, img, a, b')).toBeNull();
    expect(container.querySelectorAll('mark').length).toBeLessThanOrEqual(1);
    expect(container.textContent).toBe(snippet.replace(/\*\*/g, ''));
  });
});
