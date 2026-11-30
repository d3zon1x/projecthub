import { clsx } from 'clsx';
import { Check, Circle } from 'lucide-react';

import { passwordRules } from '../lib/validation';

interface PasswordChecklistProps {
  password: string;
  repeatPassword?: string;
}

/** The password requirements, ticked off while typing. */
export function PasswordChecklist({ password, repeatPassword }: PasswordChecklistProps) {
  return (
    <ul aria-label="Password requirements" className="flex flex-col gap-1">
      {passwordRules(password, repeatPassword).map((rule) => (
        <li
          key={rule.label}
          className={clsx(
            'flex items-center gap-1.5 text-sm',
            rule.met ? 'text-text-muted' : 'text-text-faint',
          )}
        >
          {rule.met ? (
            <Check aria-hidden className="size-3.5 text-accent" />
          ) : (
            <Circle aria-hidden className="size-3.5" />
          )}
          {rule.label}
          <span className="sr-only">{rule.met ? ' (done)' : ' (not yet)'}</span>
        </li>
      ))}
    </ul>
  );
}
