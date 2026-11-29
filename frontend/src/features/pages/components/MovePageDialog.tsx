import { clsx } from 'clsx';
import { useMemo, useState, type SubmitEvent } from 'react';

import type { PageSummary } from '@/api/types';
import { Button } from '@/components/Button';
import { InlineError } from '@/components/InlineError';
import { Modal } from '@/components/Modal';

import { buildTree, flattenTree, moveError, subtreeIds } from '../lib/tree';
import { TREE_INDENT } from './PageTreeRow';

interface MovePageDialogProps {
  page: PageSummary;
  pages: readonly PageSummary[];
  onMove: (parentId: number | null, position: number) => void;
  onOpenChange: (open: boolean) => void;
}

const ROOT = 'root';

/** Keyboard-friendly alternative to drag and drop: pick the new parent from a list of radio buttons. */
export function MovePageDialog({ page, pages, onMove, onOpenChange }: MovePageDialogProps) {
  const [selected, setSelected] = useState<string>(String(page.parent_id ?? ROOT));
  const [error, setError] = useState<string | null>(null);

  const rows = useMemo(() => {
    const everything = new Set(pages.map((item) => item.id));
    return flattenTree(buildTree(pages), everything);
  }, [pages]);
  const blocked = useMemo(() => subtreeIds(pages, page.id), [pages, page.id]);

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const parentId = selected === ROOT ? null : Number(selected);
    if (parentId === page.parent_id) {
      onOpenChange(false);
      return;
    }
    const problem = moveError(pages, page.id, parentId);
    if (problem) {
      setError(problem);
      return;
    }
    const lastPosition = pages.filter((item) => item.parent_id === parentId).length;
    onMove(parentId, lastPosition);
    onOpenChange(false);
  };

  const option = (value: string, label: string, depth: number, disabled: boolean) => (
    <label
      key={value}
      style={{ paddingLeft: 8 + depth * TREE_INDENT }}
      className={clsx(
        'flex h-7 items-center gap-2 rounded-sm pr-2 text-base',
        disabled ? 'text-text-faint' : 'cursor-pointer text-text hover:bg-hover',
        selected === value && 'bg-active',
      )}
    >
      <input
        type="radio"
        name="parent"
        value={value}
        disabled={disabled}
        checked={selected === value}
        onChange={() => {
          setSelected(value);
        }}
        className="accent-accent"
      />
      <span className="truncate">{label}</span>
    </label>
  );

  return (
    <Modal
      open
      onOpenChange={onOpenChange}
      title={`Move “${page.title || 'Untitled'}”`}
      description="Choose the new parent. The page goes to the end of its new siblings."
    >
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-3">
        <fieldset className="flex max-h-72 flex-col overflow-y-auto rounded-sm border border-border p-1">
          <legend className="sr-only">New parent</legend>
          {option(ROOT, 'Top level', 0, false)}
          {rows.map((row) =>
            option(
              String(row.page.id),
              row.page.title || 'Untitled',
              row.depth + 1,
              blocked.has(row.page.id),
            ),
          )}
        </fieldset>
        <InlineError message={error} />
        <div className="flex justify-end gap-2">
          <Button
            onClick={() => {
              onOpenChange(false);
            }}
          >
            Cancel
          </Button>
          <Button type="submit" variant="primary">
            Move
          </Button>
        </div>
      </form>
    </Modal>
  );
}
