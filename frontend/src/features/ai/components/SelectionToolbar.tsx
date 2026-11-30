import { Bold, Code, Ellipsis, Italic, Link, type LucideIcon } from 'lucide-react';
import type { MouseEvent } from 'react';

import { IconButton } from '@/components/IconButton';
import type { FormatCommand, ScreenPoint } from '@/features/editor/components/MarkdownEditor';
import { modKeyLabel } from '@/lib/platform';

const QUICK_FORMATS: readonly { command: FormatCommand; label: string; icon: LucideIcon }[] = [
  { command: 'bold', label: 'Bold', icon: Bold },
  { command: 'italic', label: 'Italic', icon: Italic },
  { command: 'code', label: 'Inline code', icon: Code },
  { command: 'link', label: 'Link', icon: Link },
];

interface SelectionToolbarProps {
  point: ScreenPoint;
  aiEnabled: boolean;
  onFormat: (command: FormatCommand) => void;
  onOpenMenu: (point: ScreenPoint) => void;
}

/** Pressing a button must not take focus (and the selection) away from the editor. */
function keepEditorFocus(event: MouseEvent) {
  event.preventDefault();
}

/** A small bar under selected text for the mouse; the keyboard way is Ctrl/Cmd+J. */
export function SelectionToolbar({
  point,
  aiEnabled,
  onFormat,
  onOpenMenu,
}: SelectionToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label="Selection"
      onMouseDown={keepEditorFocus}
      className="fixed z-30 flex items-center gap-0.5 rounded-md border border-border-strong bg-raised p-0.5 shadow-float"
      style={{ left: point.x, top: point.y + 6 }}
    >
      {QUICK_FORMATS.map((item) => (
        <IconButton
          key={item.command}
          icon={item.icon}
          label={item.label}
          size="sm"
          onClick={() => {
            onFormat(item.command);
          }}
        />
      ))}
      <span aria-hidden className="mx-0.5 h-4 w-px bg-border" />
      <IconButton
        icon={Ellipsis}
        label={aiEnabled ? 'More formatting and AI' : 'More formatting'}
        shortcut={`${modKeyLabel()} J`}
        size="sm"
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          onOpenMenu({ x: box.left, y: box.bottom });
        }}
      />
    </div>
  );
}
