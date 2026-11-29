import { PAGE_TITLE_MAX } from '@/features/pages/lib/limits';

interface TitleInputProps {
  value: string;
  autoFocus: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
}

export function TitleInput({ value, autoFocus, onChange, onSubmit }: TitleInputProps) {
  return (
    <input
      aria-label="Page title"
      placeholder="Untitled"
      autoFocus={autoFocus}
      maxLength={PAGE_TITLE_MAX}
      value={value}
      onFocus={(event) => {
        if (autoFocus) event.target.select();
      }}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          onSubmit();
        }
      }}
      className="w-full border-b border-transparent bg-transparent pb-1 text-h1 font-semibold text-text-strong placeholder:text-text-faint focus-visible:border-accent focus-visible:outline-none"
    />
  );
}
