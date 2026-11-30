import { clsx } from 'clsx';
import { useMemo, useState, type SubmitEvent } from 'react';

import type { PageSummary } from '@/api/types';
import { Button } from '@/components/Button';
import { InlineError } from '@/components/InlineError';
import { Modal } from '@/components/Modal';

import {
  buildTree,
  flattenTree,
  moveError,
  siblingIndex,
  siblingsOf,
  subtreeIds,
} from '../lib/tree';
import { TREE_INDENT } from './PageTreeRow';

interface MovePageDialogProps {
  page: PageSummary;
  pages: readonly PageSummary[];
  onMove: (parentId: number | null, position: number) => void;
  onOpenChange: (open: boolean) => void;
}

const ROOT = 'root';

const parentIdOf = (value: string) => (value === ROOT ? null : Number(value));

/**
 * Keyboard-friendly alternative to drag and drop: pick the new parent from a list of radio
 * buttons and the place among its children from a select.
 */
export function MovePageDialog({ page, pages, onMove, onOpenChange }: MovePageDialogProps) {
  const [selected, setSelected] = useState<string>(String(page.parent_id ?? ROOT));
  const [position, setPosition] = useState(() => siblingIndex(pages, page.id));
  const [error, setError] = useState<string | null>(null);

  const rows = useMemo(() => {
    const everything = new Set(pages.map((item) => item.id));
    return flattenTree(buildTree(pages), everything);
  }, [pages]);
  const blocked = useMemo(() => subtreeIds(pages, page.id), [pages, page.id]);
  const parentId = parentIdOf(selected);
  const siblings = siblingsOf(pages, parentId, page.id);

  const chooseParent = (value: string) => {
    setSelected(value);
    const newParent = parentIdOf(value);
    setPosition(
      newParent === page.parent_id
        ? siblingIndex(pages, page.id)
        : siblingsOf(pages, newParent, page.id).length,
    );
  };

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    if (parentId === page.parent_id && position === siblingIndex(pages, page.id)) {
      onOpenChange(false);
      return;
    }
    const problem = moveError(pages, page.id, parentId);
    if (problem) {
      setError(problem);
      return;
    }
    onMove(parentId, position);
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
          chooseParent(value);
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
      description="Choose the new parent and where the page goes among its pages."
    >
      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-3">
        <fieldset className="flex max-h-64 flex-col overflow-y-auto rounded-sm border border-border p-1">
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
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-text-muted">Position</span>
          <select
            value={position}
            onChange={(event) => {
              setPosition(Number(event.target.value));
            }}
            className="h-8 rounded-sm border border-border-strong bg-bg px-2 text-base text-text focus-visible:border-accent focus-visible:outline-none"
          >
            <option value={0}>At the top</option>
            {siblings.map((sibling, index) => (
              <option key={sibling.id} value={index + 1}>
                After “{sibling.title || 'Untitled'}”
                {index === siblings.length - 1 ? ' (last)' : ''}
              </option>
            ))}
          </select>
        </label>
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
