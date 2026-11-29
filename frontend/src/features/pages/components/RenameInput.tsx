import { useState } from 'react';

import { PAGE_TITLE_MAX } from '../lib/limits';

interface RenameInputProps {
  initialTitle: string;
  onSubmit: (title: string) => void;
  onCancel: () => void;
}

/** Inline title editor: Enter or leaving the field saves, Escape cancels. */
export function RenameInput({ initialTitle, onSubmit, onCancel }: RenameInputProps) {
  const [title, setTitle] = useState(initialTitle);

  const commit = () => {
    const trimmed = title.trim();
    if (trimmed && trimmed !== initialTitle) onSubmit(trimmed);
    else onCancel();
  };

  return (
    <input
      aria-label="Page title"
      autoFocus
      maxLength={PAGE_TITLE_MAX}
      value={title}
      onFocus={(event) => {
        event.target.select();
      }}
      onChange={(event) => {
        setTitle(event.target.value);
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          onCancel();
        }
      }}
      className="h-6 min-w-0 flex-1 rounded-sm border border-accent bg-bg px-1.5 text-base text-text focus-visible:outline-none"
    />
  );
}
