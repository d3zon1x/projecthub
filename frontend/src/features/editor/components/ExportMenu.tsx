import { FileDown, FileText, Files } from 'lucide-react';

import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from '@/components/Menu';
import { Spinner } from '@/components/Spinner';
import { Tooltip } from '@/components/Tooltip';

interface ExportMenuProps {
  /** An export is being prepared; the button shows it and further exports wait. */
  busy: boolean;
  onMarkdown: () => void;
  onPdf: (includeSubpages: boolean) => void;
}

/** Download the page as Markdown or as a PDF (alone or with its subpages). */
export function ExportMenu({ busy, onMarkdown, onPdf }: ExportMenuProps) {
  return (
    <Menu>
      <Tooltip content={busy ? 'Preparing the file…' : 'Export'}>
        <MenuTrigger
          aria-label="Export"
          aria-busy={busy || undefined}
          disabled={busy}
          className="inline-flex size-8 items-center justify-center rounded-sm text-text-muted transition-colors hover:bg-hover hover:text-text disabled:pointer-events-none"
        >
          {busy ? <Spinner className="size-4" /> : <FileDown aria-hidden className="size-4" />}
        </MenuTrigger>
      </Tooltip>
      <MenuContent align="end">
        <MenuLabel>Export</MenuLabel>
        <MenuItem icon={FileText} onSelect={onMarkdown}>
          Markdown (.md)
        </MenuItem>
        <MenuItem
          icon={FileDown}
          onSelect={() => {
            onPdf(false);
          }}
        >
          PDF
        </MenuItem>
        <MenuItem
          icon={Files}
          onSelect={() => {
            onPdf(true);
          }}
        >
          PDF with subpages
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}
