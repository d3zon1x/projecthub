import { clsx } from 'clsx';

import type { ProjectRole } from '@/api/types';

export function RoleBadge({ role }: { role: ProjectRole }) {
  return (
    <span
      className={clsx(
        'inline-flex h-5 items-center rounded-sm border px-1.5 text-xs font-medium',
        role === 'owner'
          ? 'border-accent/30 bg-accent-soft text-accent'
          : 'border-border-strong text-text-muted',
      )}
    >
      {role === 'owner' ? 'Owner' : 'Participant'}
    </span>
  );
}
