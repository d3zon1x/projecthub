import { clsx } from 'clsx';
import { useState, type ReactNode, type SubmitEvent } from 'react';

import type { FormatElement, FormatOptions } from '@/api/types';
import { Button } from '@/components/Button';
import { Modal } from '@/components/Modal';
import { SegmentedControl, type SegmentOption } from '@/components/SegmentedControl';

export type FormatScope = 'selection' | 'page';

const SCOPES: readonly SegmentOption<FormatScope>[] = [
  { value: 'selection', label: 'Selection' },
  { value: 'page', label: 'Whole page' },
];

const MODES: readonly SegmentOption<FormatOptions['mode']>[] = [
  { value: 'keep_wording', label: 'Keep wording' },
  { value: 'allow_edits', label: 'Allow edits' },
];

const HEADING_LEVELS: readonly SegmentOption<'1' | '2' | '3'>[] = [
  { value: '1', label: 'H1' },
  { value: '2', label: 'H2' },
  { value: '3', label: 'H3' },
];

const ELEMENTS: readonly { value: FormatElement; label: string }[] = [
  { value: 'headings', label: 'Headings' },
  { value: 'lists', label: 'Lists' },
  { value: 'code_blocks', label: 'Code blocks' },
  { value: 'tables', label: 'Tables' },
  { value: 'quotes', label: 'Quotes' },
  { value: 'emphasis', label: 'Emphasis' },
];

interface FormatWithAiDialogProps {
  open: boolean;
  hasSelection: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (scope: FormatScope, options: FormatOptions) => void;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1.5">
      <span className="text-sm font-medium text-text-muted">{label}</span>
      {children}
    </div>
  );
}

export function FormatWithAiDialog({
  open,
  hasSelection,
  onOpenChange,
  onSubmit,
}: FormatWithAiDialogProps) {
  const [scope, setScope] = useState<FormatScope>(hasSelection ? 'selection' : 'page');
  const [mode, setMode] = useState<FormatOptions['mode']>('keep_wording');
  const [elements, setElements] = useState<FormatElement[]>(['headings', 'lists', 'emphasis']);
  const [headingLevel, setHeadingLevel] = useState<'1' | '2' | '3'>('2');

  const toggle = (element: FormatElement) => {
    setElements((current) =>
      current.includes(element)
        ? current.filter((item) => item !== element)
        : [...current, element],
    );
  };

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (elements.length === 0) return;
    onSubmit(hasSelection ? scope : 'page', {
      mode,
      elements,
      top_heading_level: Number(headingLevel),
    });
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Format with AI"
      description="The AI adds Markdown structure. You review the changes before they are applied."
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        {hasSelection && (
          <Field label="Format">
            <SegmentedControl label="Format" value={scope} options={SCOPES} onChange={setScope} />
          </Field>
        )}
        <Field label="Wording">
          <SegmentedControl label="Wording" value={mode} options={MODES} onChange={setMode} />
        </Field>
        <p className="-mt-2 text-sm text-text-faint">
          {mode === 'keep_wording'
            ? 'Every word stays as it is; the result is checked and rejected if words change.'
            : 'Small wording changes are allowed where the structure needs them.'}
        </p>
        <Field label="Allowed elements">
          <div role="group" aria-label="Allowed elements" className="flex flex-wrap gap-1.5">
            {ELEMENTS.map((element) => {
              const pressed = elements.includes(element.value);
              return (
                <button
                  key={element.value}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => {
                    toggle(element.value);
                  }}
                  className={clsx(
                    'h-7 rounded-sm border px-2.5 text-sm transition-colors',
                    pressed
                      ? 'border-accent/30 bg-accent-soft text-text-strong'
                      : 'border-border-strong text-text-muted hover:bg-hover hover:text-text',
                  )}
                >
                  {element.label}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="Top heading level">
          <SegmentedControl
            label="Top heading level"
            value={headingLevel}
            options={HEADING_LEVELS}
            onChange={setHeadingLevel}
          />
        </Field>
        <div className="flex justify-end gap-2">
          <Button
            onClick={() => {
              onOpenChange(false);
            }}
          >
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={elements.length === 0}>
            Format
          </Button>
        </div>
      </form>
    </Modal>
  );
}
