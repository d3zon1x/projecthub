import { CircleAlert } from 'lucide-react';

/** A server error shown inside a form or panel, announced to screen readers. */
export function InlineError({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="flex items-start gap-2 rounded-sm border border-danger/40 bg-danger-soft px-2.5 py-2 text-sm text-text"
    >
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
      {message}
    </p>
  );
}
