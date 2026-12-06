// No app imports, so `node --test src/lib/squash-message.test.mjs` can read this file.

/** What goes under the subject of a squash commit. */
export type SquashBody = 'description' | 'commits' | 'none';

export type SquashMessage = { subject: string; body: string };

/** GitLab writes `!12`. GitHub and Azure DevOps write `#12`. */
export function squashMark(kind: string): '!' | '#' {
  return kind === 'gitlab' ? '!' : '#';
}

const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const MARKDOWN_IMAGE = /!\[[^\]]*\]\([^)]*\)/g;
const HTML_IMAGE = /<img\b[^>]*>/gi;
const TASK_LINE = /^\s*[-*+]\s+\[[ xX]\].*$/;
const HEADING = /^(#{1,6})\s+\S/;

function headingLevel(line: string): number {
  return HEADING.exec(line)?.[1].length ?? 0;
}

/**
 * Turn a request description into a commit body. It drops HTML comments (template hints), images,
 * checklist lines and headings that have nothing under them, so only the prose is left.
 */
export function cleanDescription(text: string): string {
  const lines = text
    .replace(/\r\n?/g, '\n')
    .replace(HTML_COMMENT, '')
    .replace(MARKDOWN_IMAGE, '')
    .replace(HTML_IMAGE, '')
    .split('\n')
    .filter((line) => !TASK_LINE.test(line))
    .map((line) => line.trimEnd());
  // A heading stays only when text comes before the next heading of the same or a higher level.
  const kept = lines.filter((line, index) => {
    const level = headingLevel(line);
    if (level === 0) return true;
    for (const next of lines.slice(index + 1)) {
      if (next.trim() === '') continue;
      const nextLevel = headingLevel(next);
      return nextLevel === 0 || nextLevel > level;
    }
    return false;
  });
  return kept
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** The title without a draft mark, since a merged request is no draft. */
function plainTitle(title: string): string {
  return title
    .replace(/^\s*(?:(?:\[\s*|\(\s*)(?:draft|wip)\s*[\])]|(?:draft|wip)\s*[:-])\s*/i, '')
    .trim();
}

type Input = {
  title: string;
  iid: number;
  /** `gitlab`, `github` or `azure`. */
  kind: string;
  description: string;
  /** The title of each commit in the request, oldest first. */
  commits: string[];
  body: SquashBody;
};

/** The default squash message: `title (!123)`, then the chosen body. Nothing else is added. */
export function buildSquashMessage({
  title,
  iid,
  kind,
  description,
  commits,
  body
}: Input): SquashMessage {
  const marker = `(${squashMark(kind)}${iid})`;
  const base = plainTitle(title);
  const subject = base.endsWith(marker) ? base : `${base} ${marker}`;
  if (body === 'description') return { subject, body: cleanDescription(description) };
  if (body === 'commits') {
    return { subject, body: commits.map((item) => `- ${item.trim()}`).join('\n') };
  }
  return { subject, body: '' };
}

/** The subject and body as one message, with a blank line between them. */
export function joinMessage({ subject, body }: SquashMessage): string {
  const head = subject.trim();
  const rest = body.trim();
  return rest ? `${head}\n\n${rest}` : head;
}
