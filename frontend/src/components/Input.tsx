import { clsx } from 'clsx';
import { useId, type ComponentProps, type ReactNode } from 'react';

const controlClasses = clsx(
  'w-full rounded-sm border border-border-strong bg-bg px-2.5 text-base text-text',
  'placeholder:text-text-faint transition-colors hover:border-text-faint',
  'focus-visible:border-accent focus-visible:outline-none disabled:opacity-50',
  'aria-invalid:border-danger',
);

interface FieldProps {
  label: string;
  error?: string | undefined;
  hint?: ReactNode;
}

function Field({
  id,
  label,
  error,
  hint,
  children,
}: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-text-muted">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-message`} className="text-sm text-danger">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-message`} className="text-sm text-text-faint">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

type InputProps = FieldProps & Omit<ComponentProps<'input'>, 'id'>;

export function Input({ label, error, hint, className, ...props }: InputProps) {
  const id = useId();
  return (
    <Field id={id} label={label} error={error} hint={hint}>
      <input
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-message` : undefined}
        className={clsx(controlClasses, 'h-8', className)}
        {...props}
      />
    </Field>
  );
}

type TextAreaProps = FieldProps & Omit<ComponentProps<'textarea'>, 'id'>;

export function TextArea({ label, error, hint, className, ...props }: TextAreaProps) {
  const id = useId();
  return (
    <Field id={id} label={label} error={error} hint={hint}>
      <textarea
        id={id}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-message` : undefined}
        className={clsx(controlClasses, 'min-h-20 resize-y py-1.5', className)}
        {...props}
      />
    </Field>
  );
}
