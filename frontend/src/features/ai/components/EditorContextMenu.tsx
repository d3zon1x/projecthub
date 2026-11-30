import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Bold,
  Code,
  Expand,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Languages,
  Link,
  List,
  ListOrdered,
  MessageSquareText,
  PenLine,
  Quote,
  Shrink,
  Sparkles,
  SpellCheck,
  SquareCode,
  WandSparkles,
  type LucideIcon,
} from 'lucide-react';

import type { AiTone } from '@/api/types';
import {
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
} from '@/components/Menu';
import type { FormatCommand, ScreenPoint } from '@/features/editor/components/MarkdownEditor';

import { LANGUAGES, REWRITE_LABELS, TONES, type RewriteAction } from '../lib/aiRequests';

const FORMAT_ITEMS: readonly { command: FormatCommand; label: string; icon: LucideIcon }[] = [
  { command: 'bold', label: 'Bold', icon: Bold },
  { command: 'italic', label: 'Italic', icon: Italic },
  { command: 'code', label: 'Inline code', icon: Code },
  { command: 'link', label: 'Link', icon: Link },
  { command: 'h1', label: 'Heading 1', icon: Heading1 },
  { command: 'h2', label: 'Heading 2', icon: Heading2 },
  { command: 'h3', label: 'Heading 3', icon: Heading3 },
  { command: 'bullet', label: 'Bulleted list', icon: List },
  { command: 'numbered', label: 'Numbered list', icon: ListOrdered },
  { command: 'quote', label: 'Quote', icon: Quote },
  { command: 'code_block', label: 'Code block', icon: SquareCode },
];

const REWRITE_ITEMS: readonly { action: RewriteAction; icon: LucideIcon }[] = [
  { action: 'improve', icon: Sparkles },
  { action: 'shorten', icon: Shrink },
  { action: 'expand', icon: Expand },
  { action: 'fix_grammar', icon: SpellCheck },
];

export interface SelectionMenuActions {
  format: (command: FormatCommand) => void;
  rewrite: (action: RewriteAction) => void;
  changeTone: (tone: AiTone) => void;
  translate: (language: string) => void;
  continueWriting: () => void;
  customInstruction: () => void;
  formatWithAi: () => void;
}

interface SelectionMenuProps {
  /** Where the menu opens; `null` when it is closed. */
  point: ScreenPoint | null;
  hasSelection: boolean;
  aiEnabled: boolean;
  actions: SelectionMenuActions;
  onClose: () => void;
  /** Focus goes back to the editor, not to the invisible anchor the menu was opened at. */
  onReturnFocus: () => void;
}

/**
 * The editor's own menu for selected text, opened by right-click, Ctrl/Cmd+J or the toolbar. Radix
 * provides the keyboard handling: arrows move, Enter selects, the right arrow opens a submenu, Escape
 * closes.
 */
export function SelectionMenu({
  point,
  hasSelection,
  aiEnabled,
  actions,
  onClose,
  onReturnFocus,
}: SelectionMenuProps) {
  return (
    <DropdownMenu.Root
      open={point !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DropdownMenu.Trigger asChild>
        <span
          aria-hidden
          className="pointer-events-none fixed size-0"
          style={{ left: point?.x ?? 0, top: point?.y ?? 0 }}
        />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          aria-label="Selection actions"
          // Radix labels the menu by its trigger, which here is an invisible anchor; use the label above.
          aria-labelledby={undefined}
          align="start"
          sideOffset={4}
          collisionPadding={8}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            onReturnFocus();
          }}
          className="z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-56 overflow-y-auto rounded-md border border-border-strong bg-raised p-1 shadow-float"
        >
          <MenuLabel>Format</MenuLabel>
          {FORMAT_ITEMS.map((item) => (
            <MenuItem
              key={item.command}
              icon={item.icon}
              onSelect={() => {
                actions.format(item.command);
              }}
            >
              {item.label}
            </MenuItem>
          ))}
          {aiEnabled && (
            <>
              <MenuSeparator />
              <MenuLabel>AI</MenuLabel>
              {REWRITE_ITEMS.map((item) => (
                <MenuItem
                  key={item.action}
                  icon={item.icon}
                  disabled={!hasSelection}
                  onSelect={() => {
                    actions.rewrite(item.action);
                  }}
                >
                  {REWRITE_LABELS[item.action]}
                </MenuItem>
              ))}
              <MenuSub>
                <MenuSubTrigger icon={MessageSquareText} disabled={!hasSelection}>
                  Change tone
                </MenuSubTrigger>
                <MenuSubContent>
                  {TONES.map((tone) => (
                    <MenuItem
                      key={tone.value}
                      onSelect={() => {
                        actions.changeTone(tone.value);
                      }}
                    >
                      {tone.label}
                    </MenuItem>
                  ))}
                </MenuSubContent>
              </MenuSub>
              <MenuSub>
                <MenuSubTrigger icon={Languages} disabled={!hasSelection}>
                  Translate
                </MenuSubTrigger>
                <MenuSubContent>
                  {LANGUAGES.map((language) => (
                    <MenuItem
                      key={language}
                      onSelect={() => {
                        actions.translate(language);
                      }}
                    >
                      {language}
                    </MenuItem>
                  ))}
                </MenuSubContent>
              </MenuSub>
              <MenuItem icon={PenLine} onSelect={actions.continueWriting}>
                Continue writing
              </MenuItem>
              <MenuItem icon={Sparkles} onSelect={actions.customInstruction}>
                {hasSelection ? 'Custom instruction…' : 'Write with AI…'}
              </MenuItem>
              <MenuItem icon={WandSparkles} onSelect={actions.formatWithAi}>
                Format with AI…
              </MenuItem>
            </>
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
