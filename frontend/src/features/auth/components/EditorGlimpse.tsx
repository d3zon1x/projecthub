import { clsx } from 'clsx';

const PAGES = [
  { title: 'Getting started', depth: 0, active: false },
  { title: 'Local setup', depth: 1, active: true },
  { title: 'Architecture', depth: 1, active: false },
  { title: 'Meeting notes', depth: 0, active: false },
  { title: 'Roadmap', depth: 0, active: false },
];

const LINES: readonly { text: string; tone: 'heading' | 'text' | 'muted' }[] = [
  { text: '# Local setup', tone: 'heading' },
  { text: '', tone: 'text' },
  { text: 'Install the dependencies and start', tone: 'text' },
  { text: 'the services:', tone: 'text' },
  { text: '', tone: 'text' },
  { text: '```bash', tone: 'muted' },
  { text: 'make install', tone: 'text' },
  { text: 'make dev', tone: 'text' },
  { text: '```', tone: 'muted' },
  { text: '', tone: 'text' },
  { text: '## Next steps', tone: 'heading' },
  { text: '- [x] Run the project locally', tone: 'text' },
  { text: '- [ ] Read the architecture overview', tone: 'text' },
];

const LINE_TONES = {
  heading: 'text-text-muted',
  text: 'text-text-faint',
  muted: 'text-border-strong',
};

/** A static, muted picture of the workspace next to the account forms; decoration only. */
export function EditorGlimpse() {
  return (
    <div
      aria-hidden
      className="pointer-events-none hidden flex-1 items-center justify-center border-l border-border bg-sidebar p-12 select-none lg:flex"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-md border border-border bg-bg opacity-80 shadow-float">
        <div className="flex h-9 items-center gap-1.5 border-b border-border px-3 text-sm text-text-faint">
          <span>Team handbook</span>
          <span>/</span>
          <span className="text-text-muted">Local setup</span>
        </div>
        <div className="flex">
          <div className="flex w-44 shrink-0 flex-col gap-0.5 border-r border-border bg-sidebar p-2">
            {PAGES.map((page) => (
              <span
                key={page.title}
                className={clsx(
                  'truncate rounded-sm px-2 py-1 text-sm',
                  page.active ? 'bg-active text-text-muted' : 'text-text-faint',
                )}
                style={{ paddingLeft: 8 + page.depth * 14 }}
              >
                {page.title}
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1 py-4 font-mono text-sm leading-6">
            {LINES.map((line, index) => (
              <div key={index} className="flex gap-4 px-4">
                <span className="w-4 shrink-0 text-right text-border-strong">{index + 1}</span>
                <span className={clsx('truncate', LINE_TONES[line.tone])}>{line.text || ' '}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
