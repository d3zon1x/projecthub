import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ExportMenu } from './components/ExportMenu';
import { renderApp } from '@/test/renderApp';

describe('ExportMenu', () => {
  it('offers Markdown and both PDF variants', async () => {
    const user = userEvent.setup();
    const onPdf = vi.fn();
    const onMarkdown = vi.fn();
    renderApp([
      {
        path: '/',
        element: <ExportMenu busy={false} onMarkdown={onMarkdown} onPdf={onPdf} />,
      },
    ]);

    await user.click(screen.getByRole('button', { name: 'Export' }));
    const menu = await screen.findByRole('menu');
    await user.click(within(menu).getByRole('menuitem', { name: 'PDF with subpages' }));

    expect(onPdf).toHaveBeenCalledWith(true);
    await user.click(screen.getByRole('button', { name: 'Export' }));
    await user.click(
      await within(await screen.findByRole('menu')).findByRole('menuitem', { name: 'PDF' }),
    );
    expect(onPdf).toHaveBeenLastCalledWith(false);
    await user.click(screen.getByRole('button', { name: 'Export' }));
    await user.click(
      await within(await screen.findByRole('menu')).findByRole('menuitem', {
        name: 'Markdown (.md)',
      }),
    );
    expect(onMarkdown).toHaveBeenCalledTimes(1);
  });

  it('shows progress and stops new exports while one is being prepared', () => {
    renderApp([
      {
        path: '/',
        element: <ExportMenu busy onMarkdown={vi.fn()} onPdf={vi.fn()} />,
      },
    ]);

    const trigger = screen.getByRole('button', { name: 'Export' });
    expect(trigger).toHaveAttribute('aria-busy', 'true');
    expect(trigger).toBeDisabled();
  });
});
