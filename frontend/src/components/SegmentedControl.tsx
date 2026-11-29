import { clsx } from 'clsx';
import type { LucideIcon } from 'lucide-react';
import { useRef, type KeyboardEvent } from 'react';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  value: T;
  options: readonly SegmentOption<T>[];
  onChange: (value: T) => void;
}

/**
 * A radio group drawn as joined buttons; arrow keys move the selection.
 * On narrow screens options with an icon show only the icon (the label stays for screen readers).
 */
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: SegmentedControlProps<T>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const handleKeyDown = (event: KeyboardEvent, index: number) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const nextIndex = (index + step + options.length) % options.length;
    const next = options[nextIndex];
    if (!next) return;
    onChange(next.value);
    buttons.current[nextIndex]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex h-7 items-center rounded-sm border border-border-strong bg-sidebar p-0.5"
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        const Icon = option.icon;
        return (
          <button
            key={option.value}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => {
              onChange(option.value);
            }}
            onKeyDown={(event) => {
              handleKeyDown(event, index);
            }}
            className={clsx(
              'inline-flex h-full items-center gap-1.5 rounded-[3px] px-2.5 text-sm transition-colors',
              selected ? 'bg-active text-text-strong' : 'text-text-muted hover:text-text',
            )}
          >
            {Icon && <Icon aria-hidden className="size-3.5" />}
            <span className={Icon ? 'max-xl:sr-only' : undefined}>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
