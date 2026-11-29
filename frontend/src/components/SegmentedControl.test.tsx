import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

import { SegmentedControl } from './SegmentedControl';

const options = [
  { value: 'source', label: 'Source' },
  { value: 'split', label: 'Split' },
  { value: 'preview', label: 'Preview' },
] as const;

function Harness() {
  const [value, setValue] = useState<(typeof options)[number]['value']>('preview');
  return <SegmentedControl label="View mode" value={value} options={options} onChange={setValue} />;
}

describe('SegmentedControl', () => {
  it('exposes a radio group with only the selected option in the tab order', () => {
    render(<Harness />);

    expect(screen.getByRole('radiogroup', { name: 'View mode' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Preview' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Source' })).toHaveAttribute('tabindex', '-1');
  });

  it('moves the selection with arrow keys and wraps around', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('radio', { name: 'Preview' }));
    await user.keyboard('{ArrowRight}');

    const source = screen.getByRole('radio', { name: 'Source' });
    expect(source).toHaveAttribute('aria-checked', 'true');
    expect(source).toHaveFocus();

    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('radio', { name: 'Preview' })).toHaveAttribute('aria-checked', 'true');
  });
});
