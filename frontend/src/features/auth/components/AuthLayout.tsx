import type { ReactNode } from 'react';

import { Logo } from '@/components/Logo';

interface AuthLayoutProps {
  title: string;
  children: ReactNode;
  footer: ReactNode;
}

export function AuthLayout({ title, children, footer }: AuthLayoutProps) {
  return (
    <div className="min-h-full bg-sidebar px-4 py-6">
      <Logo />
      <main className="mx-auto mt-[12vh] w-full max-w-90">
        <div className="rounded-md border border-border bg-bg p-6">
          <h1 className="text-h2 font-semibold text-text-strong">{title}</h1>
          <div className="mt-5">{children}</div>
        </div>
        <p className="mt-4 text-sm text-text-muted">{footer}</p>
      </main>
    </div>
  );
}
