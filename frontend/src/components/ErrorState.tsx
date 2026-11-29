import { TriangleAlert } from 'lucide-react';

import { Button } from './Button';

interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
}

export function ErrorState({ title = 'Something went wrong', message, onRetry }: ErrorStateProps) {
  return (
    <div role="alert" className="flex max-w-md flex-col items-start gap-3 py-6">
      <span className="flex size-8 items-center justify-center rounded-md border border-border-strong bg-danger-soft text-danger">
        <TriangleAlert aria-hidden className="size-4" />
      </span>
      <div>
        <p className="font-medium text-text-strong">{title}</p>
        <p className="mt-1 text-base text-text-muted">{message}</p>
      </div>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
