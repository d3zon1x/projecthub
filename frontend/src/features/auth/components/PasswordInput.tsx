import { Eye, EyeOff } from 'lucide-react';
import { useState, type ComponentProps, type KeyboardEvent } from 'react';

import { IconButton } from '@/components/IconButton';
import { Input } from '@/components/Input';

type PasswordInputProps = Omit<ComponentProps<typeof Input>, 'type' | 'trailing'>;

/** A password field with a show/hide button and a warning while Caps Lock is on. */
export function PasswordInput({ hint, onKeyDown, onKeyUp, onBlur, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  const checkCapsLock = (event: KeyboardEvent<HTMLInputElement>) => {
    setCapsLock(event.getModifierState('CapsLock'));
  };

  return (
    <Input
      {...props}
      type={visible ? 'text' : 'password'}
      hint={capsLock ? 'Caps Lock is on.' : hint}
      onKeyDown={(event) => {
        checkCapsLock(event);
        onKeyDown?.(event);
      }}
      onKeyUp={(event) => {
        checkCapsLock(event);
        onKeyUp?.(event);
      }}
      onBlur={(event) => {
        setCapsLock(false);
        onBlur?.(event);
      }}
      trailing={
        <IconButton
          icon={visible ? EyeOff : Eye}
          label={visible ? 'Hide password' : 'Show password'}
          size="sm"
          aria-pressed={visible}
          onClick={() => {
            setVisible(!visible);
          }}
        />
      }
    />
  );
}
