import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { MarkdownPreview } from './MarkdownPreview';

function renderMarkdown(content: string) {
  return render(<MarkdownPreview content={content} />).container;
}

describe('MarkdownPreview', () => {
  it('renders GitHub-flavoured Markdown', () => {
    const container = renderMarkdown(
      '# Title\n\n| A | B |\n| - | - |\n| 1 | 2 |\n\n- [x] done\n\n~~old~~',
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Title' })).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(container.querySelector('del')).toHaveTextContent('old');
  });

  it('highlights fenced code with a language', () => {
    const container = renderMarkdown('```python\ndef main():\n    return 1\n```');

    expect(container.querySelector('code.language-python .hljs-keyword')).toHaveTextContent('def');
  });

  it('drops raw HTML instead of rendering it', () => {
    const container = renderMarkdown(
      'Hi <script>alert(1)</script><img src=x onerror="alert(1)"><b onclick="x()">bold</b>',
    );

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('[onerror], [onclick]')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
  });

  it('removes dangerous link and image URLs', () => {
    renderMarkdown('[click](javascript:alert(1)) ![x](javascript:alert(2))');

    const link = screen.getByText('click');
    expect(link.getAttribute('href') ?? '').not.toMatch(/javascript/i);
    expect(document.querySelector('img[src^="javascript"]')).toBeNull();
  });

  it.each(['https://example.com', '//evil.example/path'])(
    'opens the external link %j in a new tab without leaking the opener',
    (href) => {
      renderMarkdown(`[docs](${href})`);

      const link = screen.getByRole('link', { name: 'docs' });
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow');
    },
  );

  it('keeps links inside the app in the same tab', () => {
    renderMarkdown('[setup](/projects/1/pages/2)');

    const link = screen.getByRole('link', { name: 'setup' });
    expect(link).not.toHaveAttribute('target');
    expect(link).not.toHaveAttribute('rel');
  });

  it('links footnotes to targets that exist and scrolls to them in place', async () => {
    const user = userEvent.setup();
    const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView');
    const container = renderMarkdown('Text with a note.[^1]\n\n[^1]: The note.');

    const reference = container.querySelector<HTMLAnchorElement>('sup a');
    if (!reference) throw new Error('footnote reference is missing');
    const targetId = decodeURIComponent(reference.hash.slice(1));
    const target = document.getElementById(targetId);
    expect(target).toHaveTextContent('The note.');

    const backReference = target?.querySelector<HTMLAnchorElement>('a[data-footnote-backref]');
    expect(document.getElementById(decodeURIComponent(backReference?.hash.slice(1) ?? ''))).toBe(
      reference,
    );

    await user.click(reference);
    expect(scrollIntoView.mock.contexts).toContain(target);
    expect(window.location.hash).toBe('');
  });

  it('keeps ids from user text prefixed, so they cannot clobber globals', () => {
    const container = renderMarkdown('Note[^location]\n\n[^location]: here');

    expect(container.querySelector('[id="location"], [name="location"]')).toBeNull();
  });

  it('loads attachment images through the authenticated client', () => {
    renderMarkdown('![diagram](/api/v1/attachments/3)');

    expect(screen.getByRole('img', { name: 'Loading diagram' })).toBeInTheDocument();
  });
});
