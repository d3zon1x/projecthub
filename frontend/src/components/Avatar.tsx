import { clsx } from 'clsx';

interface AvatarProps {
  login: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function Avatar({ login, size = 'md', className }: AvatarProps) {
  return (
    <span
      title={login}
      aria-label={login}
      role="img"
      className={clsx(
        'inline-flex shrink-0 items-center justify-center rounded-sm border border-border-strong bg-active font-medium text-text-muted uppercase select-none',
        size === 'sm' ? 'size-5 text-[10px]' : 'size-7 text-xs',
        className,
      )}
    >
      {login.slice(0, 2)}
    </span>
  );
}
