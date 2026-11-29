import { parseSnippet } from '../lib/snippet';

/** A search snippet with its matches marked; the text is always rendered as text, never as HTML. */
export function Snippet({ text }: { text: string }) {
  return (
    <>
      {parseSnippet(text).map((segment, index) =>
        segment.highlight ? (
          <mark key={index} className="rounded-[2px] bg-accent-soft px-0.5 text-text-strong">
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}
