import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { clsx } from 'clsx';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export const Menu = DropdownMenu.Root;
export const MenuTrigger = DropdownMenu.Trigger;

interface MenuContentProps {
  children: ReactNode;
  align?: 'start' | 'center' | 'end';
  className?: string;
}

export function MenuContent({ children, align = 'start', className }: MenuContentProps) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        align={align}
        sideOffset={4}
        className={clsx(
          'z-50 min-w-44 rounded-md border border-border-strong bg-raised p-1 shadow-float',
          className,
        )}
      >
        {children}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  );
}

interface MenuItemProps {
  children: ReactNode;
  icon?: LucideIcon;
  tone?: 'default' | 'danger';
  disabled?: boolean;
  onSelect?: () => void;
}

const itemClasses = clsx(
  'flex h-7 cursor-default items-center gap-2 rounded-sm px-2 text-base outline-none select-none',
  'data-disabled:opacity-50 data-highlighted:bg-hover data-[state=open]:bg-hover',
);

export function MenuItem({
  children,
  icon: Icon,
  tone = 'default',
  disabled,
  onSelect,
}: MenuItemProps) {
  return (
    <DropdownMenu.Item
      disabled={disabled}
      onSelect={onSelect}
      className={clsx(itemClasses, tone === 'danger' ? 'text-danger' : 'text-text')}
    >
      {Icon && <Icon aria-hidden className="size-4 shrink-0 text-current opacity-80" />}
      <span className="truncate">{children}</span>
    </DropdownMenu.Item>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return (
    <DropdownMenu.Label className="px-2 py-1 text-xs font-medium text-text-faint">
      {children}
    </DropdownMenu.Label>
  );
}

export function MenuSeparator() {
  return <DropdownMenu.Separator className="my-1 h-px bg-border" />;
}

export const MenuSub = DropdownMenu.Sub;

interface MenuSubTriggerProps {
  children: ReactNode;
  icon?: LucideIcon;
  disabled?: boolean;
}

/** An item that opens a submenu (with the right arrow key, Enter, or by hovering). */
export function MenuSubTrigger({ children, icon: Icon, disabled }: MenuSubTriggerProps) {
  return (
    <DropdownMenu.SubTrigger disabled={disabled} className={clsx(itemClasses, 'text-text')}>
      {Icon && <Icon aria-hidden className="size-4 shrink-0 text-current opacity-80" />}
      <span className="flex-1 truncate">{children}</span>
      <ChevronRight aria-hidden className="size-3.5 shrink-0 text-text-faint" />
    </DropdownMenu.SubTrigger>
  );
}

export function MenuSubContent({ children }: { children: ReactNode }) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.SubContent
        sideOffset={4}
        className="z-50 min-w-40 rounded-md border border-border-strong bg-raised p-1 shadow-float"
      >
        {children}
      </DropdownMenu.SubContent>
    </DropdownMenu.Portal>
  );
}
