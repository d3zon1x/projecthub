import { clsx } from 'clsx';
import {
  ChevronDown,
  Expand,
  FilePlus,
  Languages,
  LayoutList,
  ListEnd,
  MessageSquareText,
  PenLine,
  Send,
  Shrink,
  SpellCheck,
  TextQuote,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import type { AiTone } from '@/api/types';
import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { TextArea } from '@/components/Input';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/Menu';

import { INSTRUCTION_MAX, LANGUAGES, TONES, type RewriteAction } from '../lib/aiRequests';

/** What the instruction box applies to: the selection (or the page), the cursor, or a new subpage. */
export type InstructionTarget = 'auto' | 'cursor' | 'subpage';

export type PageAction = 'continue' | 'summarize' | 'format' | 'fix_grammar' | 'subpage';

const SELECTION_PREVIEW_CHARS = 140;

interface AiPanelProps {
  /** The selected text; empty when nothing is selected. */
  selectedText: string;
  pageIsEmpty: boolean;
  target: InstructionTarget;
  /** The instruction box should take focus now, the drawer being open already (then `onInstructionFocused` is called). */
  focusInstruction: boolean;
  onInstructionFocused: () => void;
  /** Disables the actions while an answer is being written. */
  busy: boolean;
  onPageAction: (action: PageAction) => void;
  onRewrite: (action: RewriteAction) => void;
  onChangeTone: (tone: AiTone) => void;
  onTranslate: (language: string) => void;
  onInstruction: (instruction: string) => void;
  onResetTarget: () => void;
  /** The result of the current request, if there is one. */
  result: ReactNode;
}

function ActionButton({
  icon: Icon,
  children,
  ...props
}: {
  icon: LucideIcon;
  children: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <Button size="sm" className="justify-start" {...props}>
      <Icon aria-hidden className="size-3.5 shrink-0" />
      {children}
    </Button>
  );
}

function ChoiceMenu<T extends string>({
  icon,
  label,
  disabled,
  options,
  onSelect,
}: {
  icon: LucideIcon;
  label: string;
  disabled: boolean;
  options: readonly { value: T; label: string }[];
  onSelect: (value: T) => void;
}) {
  const Icon = icon;
  return (
    <Menu>
      <MenuTrigger asChild disabled={disabled}>
        <Button size="sm" className="justify-start">
          <Icon aria-hidden className="size-3.5 shrink-0" />
          <span className="flex-1 text-left">{label}</span>
          <ChevronDown aria-hidden className="size-3.5 shrink-0 text-text-faint" />
        </Button>
      </MenuTrigger>
      <MenuContent>
        {options.map((option) => (
          <MenuItem
            key={option.value}
            onSelect={() => {
              onSelect(option.value);
            }}
          >
            {option.label}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}

const TARGET_LABELS: Record<Exclude<InstructionTarget, 'auto'>, string> = {
  cursor: 'Writing at the cursor',
  subpage: 'New subpage',
};

function placeholderFor(target: InstructionTarget, hasSelection: boolean): string {
  switch (target) {
    case 'cursor':
      return 'What should be written here? Leave empty to continue the text.';
    case 'subpage':
      return 'What should the new subpage be about?';
    case 'auto':
      return hasSelection
        ? 'What should change in the selected text?'
        : 'What should change on this page?';
  }
}

/** The AI tab of the page drawer: quick actions, the selected text, the result and an instruction box. */
export function AiPanel({
  selectedText,
  pageIsEmpty,
  target,
  focusInstruction,
  onInstructionFocused,
  busy,
  onPageAction,
  onRewrite,
  onChangeTone,
  onTranslate,
  onInstruction,
  onResetTarget,
  result,
}: AiPanelProps) {
  const [instruction, setInstruction] = useState('');
  const textarea = useRef<HTMLTextAreaElement>(null);
  const pageHeadingId = useId();
  const selectionHeadingId = useId();
  const selectionHintId = useId();
  const hasSelection = selectedText !== '';
  const trimmed = instruction.trim();
  const canSend = !busy && (trimmed !== '' || target === 'cursor');
  const pageDisabled = busy || pageIsEmpty;
  const selectionDisabled = busy || !hasSelection;

  useEffect(() => {
    if (!focusInstruction) return;
    textarea.current?.focus();
    onInstructionFocused();
  }, [focusInstruction, onInstructionFocused]);

  const send = () => {
    if (!canSend) return;
    onInstruction(trimmed);
    setInstruction('');
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };

  const preview =
    selectedText.length > SELECTION_PREVIEW_CHARS
      ? `${selectedText.slice(0, SELECTION_PREVIEW_CHARS).trimEnd()}…`
      : selectedText;

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby={pageHeadingId} className="flex flex-col gap-2">
        <h3 id={pageHeadingId} className="text-sm font-medium text-text-muted">
          This page
        </h3>
        <div className="grid grid-cols-2 gap-1.5">
          <ActionButton
            icon={ListEnd}
            disabled={pageDisabled}
            onClick={() => {
              onPageAction('continue');
            }}
          >
            Continue writing
          </ActionButton>
          <ActionButton
            icon={TextQuote}
            disabled={pageDisabled}
            onClick={() => {
              onPageAction('summarize');
            }}
          >
            Summarize
          </ActionButton>
          <ActionButton
            icon={LayoutList}
            disabled={pageDisabled}
            onClick={() => {
              onPageAction('format');
            }}
          >
            Format this page
          </ActionButton>
          <ActionButton
            icon={SpellCheck}
            disabled={pageDisabled}
            onClick={() => {
              onPageAction('fix_grammar');
            }}
          >
            Check grammar
          </ActionButton>
          <ActionButton
            icon={FilePlus}
            disabled={busy}
            onClick={() => {
              onPageAction('subpage');
            }}
          >
            Generate a subpage
          </ActionButton>
        </div>
        {pageIsEmpty && <p className="text-sm text-text-faint">The page is empty.</p>}
      </section>

      <section
        aria-labelledby={selectionHeadingId}
        aria-describedby={selectionHintId}
        className="flex flex-col gap-2"
      >
        <h3 id={selectionHeadingId} className="text-sm font-medium text-text-muted">
          Selected text
        </h3>
        <p
          id={selectionHintId}
          className={clsx(
            'rounded-sm border border-border px-2.5 py-2 text-sm',
            hasSelection ? 'text-text' : 'text-text-faint',
          )}
        >
          {hasSelection ? preview : 'Select text first'}
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              ['improve', 'Rewrite', PenLine],
              ['shorten', 'Shorten', Shrink],
              ['expand', 'Expand', Expand],
            ] as const
          ).map(([action, label, icon]) => (
            <ActionButton
              key={action}
              icon={icon}
              disabled={selectionDisabled}
              onClick={() => {
                onRewrite(action);
              }}
            >
              {label}
            </ActionButton>
          ))}
          <ChoiceMenu
            icon={MessageSquareText}
            label="Change tone"
            disabled={selectionDisabled}
            options={TONES}
            onSelect={onChangeTone}
          />
          <ChoiceMenu
            icon={Languages}
            label="Translate"
            disabled={selectionDisabled}
            options={LANGUAGES.map((language) => ({ value: language, label: language }))}
            onSelect={onTranslate}
          />
        </div>
      </section>

      {result}

      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        {target !== 'auto' && (
          <p className="flex items-center gap-1 self-start rounded-sm bg-accent-soft py-0.5 pr-0.5 pl-2 text-xs text-text-strong">
            {TARGET_LABELS[target]}
            <IconButton
              icon={X}
              size="sm"
              label={hasSelection ? 'Apply to the selection instead' : 'Apply to the page instead'}
              onClick={onResetTarget}
            />
          </p>
        )}
        <TextArea
          ref={textarea}
          // The drawer focuses this box when it opens on the AI tab.
          data-autofocus
          label="Instruction"
          hint="Enter to send, Shift+Enter for a new line"
          value={instruction}
          maxLength={INSTRUCTION_MAX}
          rows={3}
          placeholder={placeholderFor(target, hasSelection)}
          onChange={(event) => {
            setInstruction(event.target.value);
          }}
          onKeyDown={handleKeyDown}
          className="resize-none"
        />
        <Button type="submit" size="sm" variant="primary" disabled={!canSend} className="self-end">
          <Send aria-hidden className="size-3.5" />
          {target === 'cursor' && trimmed === '' ? 'Continue' : 'Send'}
        </Button>
      </form>
    </div>
  );
}
