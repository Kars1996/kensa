type NoteSegment =
  | { type: 'text'; text: string }
  | {
      type: 'suggestion';
      /** The lines around the comment to replace too. `null` when the block names none. */
      around: { above: number; below: number } | null;
      lines: string[];
    };

// ```suggestion, or ```suggestion:-2+1 to also replace two lines above and one below.
const FENCE = /```suggestion(?::-(\d+)\+(\d+))?[^\n]*\n([\s\S]*?)\n?```/g;

/** Split a comment into its text and its suggestion blocks, in order. */
export function splitSuggestions(body: string): NoteSegment[] {
  const segments: NoteSegment[] = [];
  let last = 0;
  for (const match of body.matchAll(FENCE)) {
    const start = match.index ?? 0;
    if (start > last) segments.push({ type: 'text', text: body.slice(last, start) });
    segments.push({
      type: 'suggestion',
      around: match[1] ? { above: Number(match[1]), below: Number(match[2]) } : null,
      lines: (match[3] ?? '').split('\n')
    });
    last = start + match[0].length;
  }
  if (last < body.length) segments.push({ type: 'text', text: body.slice(last) });
  return segments;
}

/** The file text with the lines `first..=last` (1-based) replaced. Line endings stay as the file had them. */
export function applySuggestionToText(
  text: string,
  first: number,
  last: number,
  replacement: string[]
) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  lines.splice(first - 1, last - first + 1, ...replacement);
  return lines.join(eol);
}
