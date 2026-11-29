import { useState, type SubmitEvent } from 'react';

import { Button } from '@/components/Button';
import { InlineError } from '@/components/InlineError';
import { Input, TextArea } from '@/components/Input';

import {
  PROJECT_DESCRIPTION_MAX,
  PROJECT_NAME_MAX,
  validateProject,
  type ProjectFormValues,
} from '../lib/validation';

interface ProjectFormProps {
  initialValues: ProjectFormValues;
  submitLabel: string;
  pending: boolean;
  serverError: string | null;
  onSubmit: (values: ProjectFormValues) => void;
  onCancel: () => void;
}

export function ProjectForm({
  initialValues,
  submitLabel,
  pending,
  serverError,
  onSubmit,
  onCancel,
}: ProjectFormProps) {
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<ReturnType<typeof validateProject>>({});

  const handleSubmit = (event: SubmitEvent) => {
    event.preventDefault();
    const nextErrors = validateProject(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) {
      onSubmit({ name: values.name.trim(), description: values.description.trim() });
    }
  };

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Input
        label="Name"
        name="name"
        autoFocus
        maxLength={PROJECT_NAME_MAX}
        value={values.name}
        error={errors.name}
        onChange={(event) => {
          setValues({ ...values, name: event.target.value });
        }}
      />
      <TextArea
        label="Description"
        name="description"
        maxLength={PROJECT_DESCRIPTION_MAX}
        hint="Optional."
        value={values.description}
        error={errors.description}
        onChange={(event) => {
          setValues({ ...values, description: event.target.value });
        }}
      />
      <InlineError message={serverError} />
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" loading={pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
