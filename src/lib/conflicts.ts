import type { Segment } from './bindings.gen';

/** What the user did with one conflict. `custom` carries the text they wrote. */
export type Resolution =
  | { choice: 'source' | 'target' | 'both' }
  | { choice: 'custom'; text: string };

export type Resolutions = Record<number, Resolution>;

export type ConflictSegment = Extract<Segment, { type: 'conflict' }>;

export function isConflict(segment: Segment): segment is ConflictSegment {
  return segment.type === 'conflict';
}

/** The conflicts of a file, in order. */
export function conflictsOf(segments: Segment[]): ConflictSegment[] {
  return segments.filter(isConflict);
}

/** Lines of a side, joined. The last line may have no line ending, and then the next text needs one. */
function joined(lines: string[]) {
  return lines.join('');
}

function withEnding(text: string) {
  return text === '' || text.endsWith('\n') ? text : `${text}\n`;
}

/** The text a resolution puts in the file for one conflict. `null` when it is still open. */
export function resolvedText(conflict: ConflictSegment, resolution: Resolution | undefined) {
  if (!resolution) return null;
  switch (resolution.choice) {
    case 'source':
      return joined(conflict.source);
    case 'target':
      return joined(conflict.target);
    case 'both':
      return withEnding(joined(conflict.source)) + joined(conflict.target);
    default:
      return resolution.text;
  }
}

/**
 * The file as it would be saved. A conflict the user has not settled is written back with its
 * markers, so the text always shows what is left to do.
 */
export function composeResult(segments: Segment[], resolutions: Resolutions): string {
  let text = '';
  for (const segment of segments) {
    if (!isConflict(segment)) {
      text += joined(segment.lines);
      continue;
    }
    const settled = resolvedText(segment, resolutions[segment.id]);
    if (settled !== null) {
      text += settled;
      continue;
    }
    text += `<<<<<<< ${segment.sourceLabel}\n${withEnding(joined(segment.source))}`;
    if (segment.base) text += `||||||| base\n${withEnding(joined(segment.base))}`;
    text += `=======\n${withEnding(joined(segment.target))}>>>>>>> ${segment.targetLabel}\n`;
  }
  return text;
}

/** How many conflict markers a text still has. A file needs both an opening and a closing line. */
export function markerCount(text: string) {
  const open = text.match(/^<{7}(?: .*)?$/gm)?.length ?? 0;
  const close = text.match(/^>{7}(?: .*)?$/gm)?.length ?? 0;
  return Math.min(open, close);
}

export function unresolvedCount(segments: Segment[], resolutions: Resolutions) {
  return conflictsOf(segments).filter((conflict) => !resolutions[conflict.id]).length;
}

/** A line of a side without its line ending, for display. */
export function plainLine(line: string) {
  return line.replace(/\r?\n$/, '');
}

/** The lines of a text, each with its line ending, as the core sends them. */
export function toLines(text: string) {
  return text === '' ? [] : (text.match(/[^\n]*\n|[^\n]+$/g) ?? []);
}

/** The lines around a conflict, for a model: up to `radius` plain lines before and after it. */
export function contextAround(segments: Segment[], id: number, radius = 20) {
  const index = segments.findIndex((segment) => isConflict(segment) && segment.id === id);
  const before = segments[index - 1];
  const after = segments[index + 1];
  return {
    before: before && !isConflict(before) ? before.lines.slice(-radius).map(plainLine) : [],
    after: after && !isConflict(after) ? after.lines.slice(0, radius).map(plainLine) : []
  };
}
