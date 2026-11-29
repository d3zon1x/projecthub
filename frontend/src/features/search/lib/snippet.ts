/**
 * Search snippets come from PostgreSQL's `ts_headline`, which wraps matches in `**`.
 * They are fragments of user-written Markdown, so they are never treated as HTML: the markers
 * are split into plain-text segments that React renders as text (and `<mark>` for matches).
 */

export interface SnippetSegment {
  text: string;
  highlight: boolean;
}

const MARKER = '**';

export function parseSnippet(snippet: string): SnippetSegment[] {
  const parts = snippet.split(MARKER);
  // An odd number of parts means every opening marker has a closing one.
  const balanced = parts.length % 2 === 1;
  const segments: SnippetSegment[] = [];

  parts.forEach((text, index) => {
    const isLastUnclosed = !balanced && index === parts.length - 1;
    const highlight = index % 2 === 1 && !isLastUnclosed;
    const value = isLastUnclosed ? `${MARKER}${text}` : text;
    if (!value) return;
    const previous = segments.at(-1);
    if (previous?.highlight === highlight) previous.text += value;
    else segments.push({ text: value, highlight });
  });

  return segments;
}
