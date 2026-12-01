import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  Bold,
  Bot,
  ClipboardPaste,
  Code,
  Copy,
  Expand,
  Heading,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Languages,
  Link,
  List,
  ListEnd,
  ListOrdered,
  MessageSquareText,
  Minus,
  PenLine,
  Plus,
  Quote,
  Scissors,
  Shrink,
  SpellCheck,
  SquareCode,
  SquarePen,
  Table,
  TextCursorInput,
  Type,
  type LucideIcon,
} from 'lucide-react';

import type { AiTone } from '@/api/types';
import {
  MenuItem,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
} from '@/components/Menu';
import type { FormatCommand, ScreenPoint } from '@/features/editor/components/MarkdownEditor';
import type { InsertBlock } from '@/features/editor/lib/formatting';

import { LANGUAGES, REWRITE_LABELS, TONES, type RewriteAction } from '../lib/aiRequests';

interface Entry<T> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

const INLINE_FORMATS: readonly Entry<FormatCommand>[] = [
  { value: 'bold', label: 'Bold', icon: Bold },
  { value: 'italic', label: 'Italic', icon: Italic },
  { value: 'code', label: 'Inline code', icon: Code },
  { value: 'link', label: 'Link', icon: Link },
];

const HEADINGS: readonly Entry<'h1' | 'h2' | 'h3'>[] = [
  { value: 'h1', label: 'Heading 1', icon: Heading1 },
  { value: 'h2', label: 'Heading 2', icon: Heading2 },
  { value: 'h3', label: 'Heading 3', icon: Heading3 },
];

const LISTS: readonly Entry<FormatCommand>[] = [
  { value: 'bullet', label: 'Bulleted list', icon: List },
  { value: 'numbered', label: 'Numbered list', icon: ListOrdered },
];

const BLOCK_FORMATS: readonly Entry<FormatCommand>[] = [
  { value: 'quote', label: 'Quote', icon: Quote },
  { value: 'code_block', label: 'Code block', icon: SquareCode },
];

const LANGUAGE_ENTRIES: readonly Entry<string>[] = LANGUAGES.map((language) => ({
  value: language,
  label: language,
}));

const BLOCKS: readonly Entry<InsertBlock>[] = [
  { value: 'code_block', label: 'Code block', icon: SquareCode },
  { value: 'table', label: 'Table', icon: Table },
  { value: 'quote', label: 'Quote', icon: Quote },
  { value: 'divider', label: 'Divider', icon: Minus },
];

const REWRITES: readonly Entry<RewriteAction>[] = [
  { value: 'improve', label: REWRITE_LABELS.improve, icon: PenLine },
  { value: 'shorten', label: REWRITE_LABELS.shorten, icon: Shrink },
  { value: 'expand', label: REWRITE_LABELS.expand, icon: Expand },
  { value: 'fix_grammar', label: REWRITE_LABELS.fix_grammar, icon: SpellCheck },
];

export interface EditorMenuActions {
  format: (command: FormatCommand) => void;
  insertBlock: (block: InsertBlock) => void;
  cut: () => void;
  copy: () => void;
  paste: () => void;
  rewrite: (action: RewriteAction) => void;
  changeTone: (tone: AiTone) => void;
  translate: (language: string) => void;
  /** Open the AI panel's instruction box for the selection. */
  customInstruction: () => void;
  /** Open the AI panel to write at the cursor. */
  writeAtCursor: () => void;
  /** Continue the text before the cursor, with no instruction. */
  continueWriting: () => void;
}

interface EditorContextMenuProps {
  /** Where the menu opens; `null` when it is closed. */
  point: ScreenPoint | null;
  hasSelection: boolean;
  aiEnabled: boolean;
  actions: EditorMenuActions;
  onClose: () => void;
  /** Focus goes back to the editor, not to the invisible anchor the menu was opened at. */
  onReturnFocus: () => void;
}

function Items<T>({
  entries,
  onSelect,
}: {
  entries: readonly Entry<T>[];
  onSelect: (value: T) => void;
}) {
  return entries.map((entry) => (
    <MenuItem
      key={entry.label}
      icon={entry.icon}
      onSelect={() => {
        onSelect(entry.value);
      }}
    >
      {entry.label}
    </MenuItem>
  ));
}

/**
 * The editor's own right-click menu (Shift+right-click keeps the browser's), also opened by Ctrl/Cmd+J
 * and the selection toolbar. Radix provides the keyboard handling: arrows move, Enter selects, the right
 * arrow opens a submenu and the left arrow or Escape closes it.
 */
export function EditorContextMenu({
  point,
  hasSelection,
  aiEnabled,
  actions,
  onClose,
  onReturnFocus,
}: EditorContextMenuProps) {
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
          aria-label={hasSelection ? 'Selection actions' : 'Editor actions'}
          // Radix labels the menu by its trigger, which here is an invisible anchor; use the label above.
          aria-labelledby={undefined}
          align="start"
          sideOffset={4}
          collisionPadding={8}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            onReturnFocus();
          }}
          className="z-50 max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-52 overflow-y-auto rounded-md border border-border-strong bg-raised p-1 shadow-float"
        >
          {hasSelection ? (
            <>
              <MenuSub>
                <MenuSubTrigger icon={Type}>Format</MenuSubTrigger>
                <MenuSubContent>
                  <Items entries={INLINE_FORMATS} onSelect={actions.format} />
                  <MenuSub>
                    <MenuSubTrigger icon={Heading}>Heading</MenuSubTrigger>
                    <MenuSubContent>
                      <Items entries={HEADINGS} onSelect={actions.format} />
                    </MenuSubContent>
                  </MenuSub>
                  <MenuSub>
                    <MenuSubTrigger icon={List}>List</MenuSubTrigger>
                    <MenuSubContent>
                      <Items entries={LISTS} onSelect={actions.format} />
                    </MenuSubContent>
                  </MenuSub>
                  <Items entries={BLOCK_FORMATS} onSelect={actions.format} />
                </MenuSubContent>
              </MenuSub>
              {aiEnabled && (
                <MenuSub>
                  <MenuSubTrigger icon={Bot}>AI</MenuSubTrigger>
                  <MenuSubContent>
                    <Items entries={REWRITES} onSelect={actions.rewrite} />
                    <MenuSub>
                      <MenuSubTrigger icon={MessageSquareText}>Change tone</MenuSubTrigger>
                      <MenuSubContent>
                        <Items entries={TONES} onSelect={actions.changeTone} />
                      </MenuSubContent>
                    </MenuSub>
                    <MenuSub>
                      <MenuSubTrigger icon={Languages}>Translate</MenuSubTrigger>
                      <MenuSubContent>
                        <Items entries={LANGUAGE_ENTRIES} onSelect={actions.translate} />
                      </MenuSubContent>
                    </MenuSub>
                    <MenuSeparator />
                    <MenuItem icon={TextCursorInput} onSelect={actions.customInstruction}>
                      Custom instruction…
                    </MenuItem>
                  </MenuSubContent>
                </MenuSub>
              )}
            </>
          ) : (
            <>
              {aiEnabled && (
                <>
                  <MenuItem icon={SquarePen} onSelect={actions.writeAtCursor}>
                    Write with AI…
                  </MenuItem>
                  <MenuItem icon={ListEnd} onSelect={actions.continueWriting}>
                    Continue writing
                  </MenuItem>
                </>
              )}
              <MenuSub>
                <MenuSubTrigger icon={Plus}>Insert block</MenuSubTrigger>
                <MenuSubContent>
                  <MenuSub>
                    <MenuSubTrigger icon={Heading}>Heading</MenuSubTrigger>
                    <MenuSubContent>
                      <Items entries={HEADINGS} onSelect={actions.insertBlock} />
                    </MenuSubContent>
                  </MenuSub>
                  <Items entries={BLOCKS} onSelect={actions.insertBlock} />
                </MenuSubContent>
              </MenuSub>
            </>
          )}
          <MenuSeparator />
          <MenuItem icon={Scissors} disabled={!hasSelection} onSelect={actions.cut}>
            Cut
          </MenuItem>
          <MenuItem icon={Copy} disabled={!hasSelection} onSelect={actions.copy}>
            Copy
          </MenuItem>
          <MenuItem icon={ClipboardPaste} onSelect={actions.paste}>
            Paste
          </MenuItem>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
