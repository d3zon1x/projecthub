import { useEffect, useRef, type ReactNode } from 'react';

import { Logo } from '@/components/Logo';

import { EditorGlimpse } from './EditorGlimpse';

interface AuthLayoutProps {
  title: string;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  /** Pages without a field to start in (messages) move focus to their heading instead. */
  focusTitle?: boolean;
}

/** The account pages: the form on the left, a quiet picture of the editor on the right (wide screens). */
export function AuthLayout({ title, description, children, footer, focusTitle }: AuthLayoutProps) {
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (focusTitle) heading.current?.focus();
  }, [focusTitle, title]);

  return (
    <div className="flex min-h-full bg-bg">
      <div className="flex w-full flex-col px-6 py-6 lg:w-[min(36rem,45%)] lg:shrink-0 lg:px-12">
        <Logo />
        <main className="mx-auto my-auto w-full max-w-90 py-10">
          <h1
            ref={heading}
            tabIndex={-1}
            className="text-h2 font-semibold text-text-strong focus:outline-none"
          >
            {title}
          </h1>
          {description && <div className="mt-1.5 text-base text-text-muted">{description}</div>}
          {children && <div className="mt-6">{children}</div>}
          {footer && <p className="mt-6 text-sm text-text-muted">{footer}</p>}
        </main>
      </div>
      <EditorGlimpse />
    </div>
  );
}
