import { useState, type SubmitEvent } from 'react';

import { Button } from '@/components/Button';
import { TextArea } from '@/components/Input';
import { Modal } from '@/components/Modal';

export const INSTRUCTION_MAX = 500;

interface InstructionDialogProps {
  open: boolean;
  /** `true`: write new text at the cursor; `false`: rewrite the selected text. */
  insert: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (instruction: string) => void;
}

export function InstructionDialog({
  open,
  insert,
  onOpenChange,
  onSubmit,
}: InstructionDialogProps) {
  const [instruction, setInstruction] = useState('');
  const trimmed = instruction.trim();

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (!trimmed) return;
    onSubmit(trimmed);
    setInstruction('');
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={insert ? 'Write with AI' : 'Custom instruction'}
      description={
        insert
          ? 'The AI writes new text at the cursor, using the text above it as context.'
          : 'The AI rewrites the selected text as you describe.'
      }
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-3">
        <TextArea
          label="Instruction"
          name="instruction"
          maxLength={INSTRUCTION_MAX}
          value={instruction}
          hint={
            insert
              ? 'For example: “Write an introduction for this page”'
              : 'For example: “Turn this into a table”'
          }
          onChange={(event) => {
            setInstruction(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div className="flex justify-end gap-2">
          <Button
            onClick={() => {
              onOpenChange(false);
            }}
          >
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!trimmed}>
            {insert ? 'Write' : 'Apply'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
