import { clsx } from 'clsx';
import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { useSyncExternalStore } from 'react';

import { IconButton } from './IconButton';
import { getToasts, subscribeToToasts, toast } from './toastStore';

/** Renders the global toast queue in the bottom-right corner. Mounted once by the app providers. */
export function Toaster() {
  const toasts = useSyncExternalStore(subscribeToToasts, getToasts);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-80 max-w-[calc(100vw-32px)] flex-col gap-2"
    >
      {toasts.map((item) => {
        const Icon = item.tone === 'success' ? CircleCheck : CircleAlert;
        return (
          <div
            key={item.id}
            role={item.tone === 'error' ? 'alert' : 'status'}
            className="pointer-events-auto flex items-start gap-2 rounded-md border border-border-strong bg-raised py-2 pr-1.5 pl-3 shadow-float"
          >
            <Icon
              aria-hidden
              className={clsx(
                'mt-0.5 size-4 shrink-0',
                item.tone === 'success' ? 'text-success' : 'text-danger',
              )}
            />
            <p className="min-w-0 flex-1 text-base break-words text-text">{item.message}</p>
            <IconButton
              icon={X}
              label="Dismiss"
              size="sm"
              onClick={() => {
                toast.dismiss(item.id);
              }}
            />
          </div>
        );
      })}
    </div>
  );
}
