import { useState, type RefObject } from 'react';

import type { AiRequest, AiTone, FormatOptions } from '@/api/types';
import { toast } from '@/components/toastStore';
import type {
  EditorHandle,
  FormatCommand,
  ScreenPoint,
} from '@/features/editor/components/MarkdownEditor';

import { AiResultPanel } from '../components/AiResultPanel';
import { FormatWithAiDialog, type FormatScope } from '../components/FormatWithAiDialog';
import { InstructionDialog } from '../components/InstructionDialog';
import { SelectionMenu } from '../components/SelectionMenu';
import { SelectionToolbar } from '../components/SelectionToolbar';
import { CONTEXT_CHARS, separatorBefore, type RewriteAction } from '../lib/aiRequests';
import { useAiEnabled } from './useAiEnabled';
import { useAiRun, type AiJob } from './useAiRun';

const TEXT_CHANGED =
  'The text changed while the AI was writing, so the result was not applied. Copy it, or select the text again and retry.';

/** Where "Write with AI" puts its text: at the cursor, or where `/ai` was typed. */
interface InsertPoint {
  position: number;
}

/**
 * The selection menu, toolbar, AI dialogs and result panel of the page editor. Returns the handlers
 * for `MarkdownEditor` and the elements to render inside the editor area.
 */
export function useEditorAssistant(editorRef: RefObject<EditorHandle | null>, pageId: number) {
  const aiEnabled = useAiEnabled();
  const { run, start, cancel } = useAiRun(pageId);
  const [menuPoint, setMenuPoint] = useState<ScreenPoint | null>(null);
  const [toolbarPoint, setToolbarPoint] = useState<ScreenPoint | null>(null);
  const [hasSelection, setHasSelection] = useState(false);
  const [instruction, setInstruction] = useState<{ insertAt: InsertPoint | null } | null>(null);
  /** The Format with AI dialog, and whether text was selected when it opened. */
  const [formatDialog, setFormatDialog] = useState<{ hasSelection: boolean } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const editor = () => editorRef.current;

  const startJob = (job: AiJob) => {
    setNotice(null);
    editor()?.trackRange(job.range);
    start(job);
  };

  /** A request about the selected text, whose result replaces it. */
  const replaceSelection = (build: (text: string) => AiRequest) => {
    const selection = editor()?.getSelection();
    if (!selection || selection.from === selection.to) return;
    startJob({
      request: build(selection.text),
      range: { from: selection.from, to: selection.to },
      original: selection.text,
      placement: 'replace',
    });
  };

  /** A request for new text after `position`, with the text before it as context. */
  const writeAfter = (position: number, build: (context: string) => AiRequest) => {
    const context = editor()?.getText(Math.max(0, position - CONTEXT_CHARS), position) ?? '';
    startJob({
      request: build(context),
      range: { from: position, to: position },
      original: '',
      placement: 'after',
    });
  };

  const continueWriting = () => {
    const selection = editor()?.getSelection();
    if (!selection) return;
    if (selection.from === selection.to) {
      writeAfter(selection.to, (context) => ({ action: 'continue', text: context }));
      return;
    }
    startJob({
      request: { action: 'continue', text: selection.text },
      range: { from: selection.from, to: selection.to },
      original: selection.text,
      placement: 'after',
    });
  };

  const runInstruction = (text: string) => {
    const insertAt = instruction?.insertAt ?? null;
    setInstruction(null);
    if (insertAt) {
      writeAfter(insertAt.position, (context) => ({
        action: 'custom',
        text: context,
        instruction: text,
        options: { placement: 'insert' },
      }));
    } else {
      replaceSelection((selected) => ({
        action: 'custom',
        text: selected,
        instruction: text,
        options: { placement: 'replace' },
      }));
    }
  };

  const runFormat = (scope: FormatScope, options: FormatOptions) => {
    setFormatDialog(null);
    const current = editor();
    if (!current) return;
    const selection = current.getSelection();
    const range =
      scope === 'selection'
        ? { from: selection.from, to: selection.to }
        : { from: 0, to: current.getLength() };
    const original = current.getText(range.from, range.to);
    startJob({
      request: { action: 'format', text: original, options },
      range,
      original,
      placement: 'replace',
    });
  };

  const openMenu = (point: ScreenPoint) => {
    setHasSelection(Boolean(editor()?.getSelection().text));
    setToolbarPoint(null);
    setMenuPoint(point);
  };

  const close = () => {
    cancel();
    setNotice(null);
    editor()?.trackRange(null);
    editor()?.focus();
  };

  /** Apply the result as one edit (one undo step), unless the original text changed meanwhile. */
  const accept = () => {
    const current = editor();
    if (run.status !== 'done' || !current) return;
    const { job, result } = run;
    const range = current.trackedRange();
    if (!range || current.getText(range.from, range.to) !== job.original) {
      setNotice(TEXT_CHANGED);
      return;
    }
    if (job.placement === 'replace') {
      current.replaceRange(range.from, range.to, result);
    } else {
      const before = current.getText(Math.max(0, range.to - 2), range.to);
      current.replaceRange(range.to, range.to, separatorBefore(before) + result);
    }
    close();
  };

  const copyResult = async () => {
    if (run.status !== 'done') return;
    try {
      await navigator.clipboard.writeText(run.result);
      toast.success('Result copied');
    } catch {
      toast.error('Copying failed.');
    }
  };

  const menuActions = {
    format: (command: FormatCommand) => editor()?.applyFormat(command),
    rewrite: (action: RewriteAction) => {
      replaceSelection((text) => ({ action, text }));
    },
    changeTone: (tone: AiTone) => {
      replaceSelection((text) => ({ action: 'change_tone', text, options: { tone } }));
    },
    translate: (language: string) => {
      replaceSelection((text) => ({ action: 'translate', text, options: { language } }));
    },
    continueWriting,
    customInstruction: () => {
      const selection = editor()?.getSelection();
      const empty = !selection || selection.from === selection.to;
      setInstruction({ insertAt: empty ? { position: selection?.to ?? 0 } : null });
    },
    formatWithAi: () => {
      setFormatDialog({ hasSelection: Boolean(editor()?.getSelection().text) });
    },
  };

  const editorProps = {
    onSelectionMenu: openMenu,
    onSelectionToolbar: setToolbarPoint,
    onAiLine: (position: number) => {
      if (!aiEnabled) return false;
      setInstruction({ insertAt: { position } });
      return true;
    },
  };

  const overlay = (
    <>
      <SelectionMenu
        point={menuPoint}
        hasSelection={hasSelection}
        aiEnabled={aiEnabled}
        actions={menuActions}
        onClose={() => {
          setMenuPoint(null);
        }}
        onReturnFocus={() => editor()?.focus()}
      />
      {toolbarPoint && !menuPoint && (
        <SelectionToolbar
          point={toolbarPoint}
          aiEnabled={aiEnabled}
          onFormat={menuActions.format}
          onOpenMenu={openMenu}
        />
      )}
      <InstructionDialog
        open={instruction !== null}
        insert={instruction?.insertAt != null}
        onOpenChange={(open) => {
          if (!open) setInstruction(null);
        }}
        onSubmit={runInstruction}
      />
      {formatDialog && (
        <FormatWithAiDialog
          open
          hasSelection={formatDialog.hasSelection}
          onOpenChange={(open) => {
            if (!open) setFormatDialog(null);
          }}
          onSubmit={runFormat}
        />
      )}
      {run.status !== 'idle' && (
        <div className="absolute bottom-4 left-1/2 z-20 w-[min(40rem,calc(100%-2rem))] -translate-x-1/2">
          <AiResultPanel
            run={run}
            notice={notice}
            onCancel={close}
            onAccept={accept}
            onRetry={() => {
              startJob({ ...run.job, range: editor()?.trackedRange() ?? run.job.range });
            }}
            onCopy={() => void copyResult()}
          />
        </div>
      )}
    </>
  );

  return { editorProps, overlay };
}
