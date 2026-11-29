import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex max-w-sm flex-col items-start gap-3 py-6">
      <span className="flex size-8 items-center justify-center rounded-md border border-border-strong bg-raised text-text-muted">
        <Icon aria-hidden className="size-4" />
      </span>
      <div>
        <p className="font-medium text-text-strong">{title}</p>
        {description && <p className="mt-1 text-base text-text-muted">{description}</p>}
      </div>
      {action}
    </div>
  );
}
