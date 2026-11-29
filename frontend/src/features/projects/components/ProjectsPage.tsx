import { AccountMenu } from '@/features/auth/components/AccountMenu';
import { Logo } from '@/components/Logo';

export function ProjectsPage() {
  return (
    <div className="flex min-h-full flex-col">
      <header className="flex h-12 items-center justify-between border-b border-border bg-sidebar px-4">
        <Logo />
        <AccountMenu />
      </header>
      <main className="mx-auto w-full max-w-4xl px-6 py-8">
        <h1 className="text-h2 font-semibold text-text-strong">Projects</h1>
      </main>
    </div>
  );
}
