// No imports: this file is read by `node --test` as well as by the app.

/** The ideas a title can point at. Each host names them its own way, so they are mapped to its kinds. */
export type KindIdea = 'epic' | 'feature' | 'story' | 'task' | 'bug';

const WORDS: Array<[KindIdea, RegExp]> = [
  ['epic', /\b(epic|initiative|roadmap|programme|program)\b/i],
  [
    'bug',
    /\b(fix(es|ed)?|bugs?|crash(es|ed|ing)?|errors?|broken|regressions?|fails?|failing|failed|exceptions?|leaks?|flicker\w*|wrong|incorrect|cannot|can'?t|doesn'?t|does not|not working|freez\w+|hangs?|stuck|typo)\b/i
  ],
  [
    'task',
    /\b(tasks?|chores?|refactor\w*|updates?|upgrade|bump|migrat\w+|clean\s?up|remove|retire|rename|document\w*|docs|pin|rotate|provision|reuse|split|cache|tidy)\b/i
  ],
  [
    'feature',
    /\b(features?|add|support|allow|let|enable|implement\w*|introduce|offline|export|import|show|new)\b/i
  ]
];

/** The names a host may use for an idea, best first. A kind that none of them matches is not offered. */
const NAMES: Record<KindIdea, string[]> = {
  epic: ['epic', 'initiative'],
  feature: ['feature', 'user story', 'story', 'product backlog item', 'requirement'],
  story: ['user story', 'story', 'product backlog item', 'requirement', 'feature'],
  task: ['task', 'chore', 'issue'],
  bug: ['bug', 'defect', 'issue']
};

/** The idea a text points at, or `null`. The title counts first, the description only if it has nothing. */
export function kindIdea(title: string, description = ''): KindIdea | null {
  const read = (text: string) => {
    for (const [idea, pattern] of WORDS) if (pattern.test(text)) return idea;
    return null;
  };
  return read(title) ?? read(description.slice(0, 400));
}

/** The kind of a host that stands for an idea, with the host's own spelling. */
export function kindFor(idea: KindIdea, available: string[]): string | null {
  for (const name of NAMES[idea]) {
    const hit = available.find((kind) => kind.toLowerCase() === name);
    if (hit) return hit;
  }
  return null;
}

/**
 * The kind to suggest for a title and a description, among the kinds the project offers. It works
 * with no network and no model, from plain words. `null` means no good guess, so nothing is said.
 */
export function suggestKind(
  title: string,
  description: string,
  available: string[]
): string | null {
  const idea = kindIdea(title, description);
  return idea === null ? null : kindFor(idea, available);
}

/** How high a kind sits in a work item tree: 0 for an epic, down to 3 for a task or a bug. */
export function kindLevel(kind: string): number {
  const name = kind.toLowerCase();
  if (name === 'epic' || name === 'initiative') return 0;
  if (name === 'feature') return 1;
  if (['user story', 'story', 'product backlog item', 'requirement'].includes(name)) return 2;
  return 3;
}
