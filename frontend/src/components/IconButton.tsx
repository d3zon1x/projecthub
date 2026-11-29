import { clsx } from 'clsx';
import type { LucideIcon } from 'lucide-react';
import type { ComponentProps } from 'react';

import { Tooltip } from './Tooltip';

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children' | 'aria-label'> {
  icon: LucideIcon;
  /** Accessible name, also shown as the tooltip. */
  label: string;
  shortcut?: string;
  size?: 'sm' | 'md';
  active?: boolean;
}

export function IconButton({
  icon: Icon,
  label,
  shortcut,
  size = 'md',
  active = false,
  className,
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <Tooltip content={label} shortcut={shortcut}>
      <button
        type={type}
        aria-label={label}
        className={clsx(
          'inline-flex shrink-0 items-center justify-center rounded-sm text-text-muted transition-colors',
          'hover:bg-hover hover:text-text disabled:pointer-events-none disabled:opacity-50',
          size === 'sm' ? 'size-6' : 'size-8',
          active && 'bg-active text-text',
          className,
        )}
        {...props}
      >
        <Icon aria-hidden className={size === 'sm' ? 'size-3.5' : 'size-4'} />
      </button>
    </Tooltip>
  );
}
