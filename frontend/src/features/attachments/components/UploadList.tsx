import { CircleAlert, Upload, X } from 'lucide-react';

import { IconButton } from '@/components/IconButton';

import type { UploadItem } from '../hooks/useFileUploads';

interface UploadListProps {
  items: readonly UploadItem[];
  onDismiss: (id: number) => void;
}

/** Progress and errors of running uploads. */
export function UploadList({ items, onDismiss }: UploadListProps) {
  if (items.length === 0) return null;
  return (
    <ul aria-label="Uploads" className="flex flex-col gap-1.5">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex items-start gap-2 rounded-md border border-border-strong bg-raised px-2.5 py-2 shadow-float"
        >
          {item.error ? (
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-danger" />
          ) : (
            <Upload aria-hidden className="mt-0.5 size-4 shrink-0 text-text-faint" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-text">{item.name}</p>
            {item.error ? (
              <p role="alert" className="text-sm text-danger">
                {item.error}
              </p>
            ) : (
              <div
                role="progressbar"
                aria-label={`Uploading ${item.name}`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(item.progress * 100)}
                className="mt-1.5 h-1 overflow-hidden rounded-sm bg-active"
              >
                <div
                  className="h-full bg-accent transition-[width]"
                  style={{ width: `${Math.round(item.progress * 100)}%` }}
                />
              </div>
            )}
          </div>
          {item.error && (
            <IconButton
              icon={X}
              label={`Dismiss ${item.name}`}
              size="sm"
              onClick={() => {
                onDismiss(item.id);
              }}
            />
          )}
        </li>
      ))}
    </ul>
  );
}
