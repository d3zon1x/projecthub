export function ProjectInitial({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="flex size-7 shrink-0 items-center justify-center rounded-sm border border-border-strong bg-active text-sm font-semibold text-text"
    >
      {name.trim().charAt(0).toUpperCase() || '·'}
    </span>
  );
}
