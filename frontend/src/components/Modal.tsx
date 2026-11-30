import * as Dialog from '@radix-ui/react-dialog';
import { clsx } from 'clsx';
import { X } from 'lucide-react';
import { useRef, type ReactNode } from 'react';

import { IconButton } from './IconButton';

interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  /** `sheet` slides in from the right edge (history, attachments). */
  variant?: 'dialog' | 'sheet';
  size?: 'sm' | 'md' | 'lg';
  /** When false, Escape and outside clicks do not close the modal and there is no close button. */
  dismissible?: boolean;
  /**
   * When false, the page behind stays usable: no overlay, no focus trap, and clicks outside do not
   * close it (Escape and the close button do). Used by the page drawer next to the editor.
   */
  modal?: boolean;
}

const dialogSizes = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-2xl' };

const FOCUSABLE = 'input:not([readonly]), textarea, select, button, [href], [tabindex="0"]';

const preventDefault = (event: Event) => {
  event.preventDefault();
};

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  variant = 'dialog',
  size = 'md',
  dismissible = true,
  modal = true,
}: ModalProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const footerRef = useRef<HTMLElement>(null);

  /** Start on a field marked `data-autofocus`, else the first field or footer button, not on Close. */
  const focusBody = (event: Event) => {
    event.preventDefault();
    const target =
      bodyRef.current?.querySelector<HTMLElement>('[data-autofocus]') ??
      bodyRef.current?.querySelector<HTMLElement>(FOCUSABLE) ??
      footerRef.current?.querySelector<HTMLElement>(FOCUSABLE) ??
      contentRef.current;
    target?.focus();
  };
  /** Escape typed in the page behind a non-modal sheet (the editor) belongs to that page. */
  const handleEscape = (event: KeyboardEvent) => {
    const focusInside = contentRef.current?.contains(document.activeElement) ?? false;
    if (!dismissible || (!modal && !focusInside)) event.preventDefault();
  };
  const preventOutside = dismissible && modal ? undefined : preventDefault;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange} modal={modal}>
      <Dialog.Portal>
        {modal && <Dialog.Overlay className="fixed inset-0 z-40 bg-overlay" />}
        <Dialog.Content
          ref={contentRef}
          onOpenAutoFocus={focusBody}
          {...(description ? {} : { 'aria-describedby': undefined })}
          onEscapeKeyDown={handleEscape}
          onPointerDownOutside={preventOutside}
          onInteractOutside={preventOutside}
          className={clsx(
            'fixed z-50 flex flex-col border border-border-strong bg-raised shadow-float focus:outline-none',
            variant === 'dialog'
              ? clsx(
                  'top-[12vh] left-1/2 max-h-[76vh] w-[calc(100vw-32px)] -translate-x-1/2 rounded-md',
                  dialogSizes[size],
                )
              : 'inset-y-0 right-0 w-sheet max-w-full border-y-0 border-r-0',
          )}
        >
          <header className="flex items-start gap-3 border-b border-border px-4 py-3">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-lg font-semibold text-text-strong">
                {title}
              </Dialog.Title>
              {description && (
                <Dialog.Description className="mt-0.5 text-sm text-text-muted">
                  {description}
                </Dialog.Description>
              )}
            </div>
            {dismissible && (
              <Dialog.Close asChild>
                <IconButton icon={X} label="Close" size="sm" />
              </Dialog.Close>
            )}
          </header>
          {children && (
            <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
              {children}
            </div>
          )}
          {footer && (
            <footer
              ref={footerRef}
              className="flex justify-end gap-2 border-t border-border px-4 py-3"
            >
              {footer}
            </footer>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
