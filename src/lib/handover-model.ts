/** The facts a handover note is built from. Each part is optional, so a note works with what Kensa has. */
export type HandoverFacts = {
  kind: 'request' | 'issue' | 'branch';
  title: string;
  /** `!12`, `#1234` or the branch name. */
  mark: string;
  description: string;
  branch?: string;
  target?: string;
  /** `opened`, `merged`, `closed` for a request. For an issue, the host's state name. */
  state?: string;
  draft?: boolean;
  hasConflicts?: boolean;
  mergeable?: boolean;
  commits?: Array<{ shortSha: string; title: string }>;
  files?: { count: number; added: number; removed: number };
  /** Steps of a saved guide, which say in order what the change does. */
  guide?: Array<{ title: string; summary: string }>;
  pipeline?: { status: string; failed: string[] } | null;
  approvals?: { have: number; need: number } | null;
  openThreads?: Array<{ where: string; author: string; excerpt: string }>;
  uncommitted?: number;
  unpushed?: number;
  ahead?: number;
  behind?: number;
  issue?: {
    key: string;
    state: string;
    assignee: string | null;
    requests: Array<{ mark: string; title: string; url: string }>;
    children?: { done: number; total: number };
  };
  hints?: { snippets: string[]; scripts: string[] };
  reviewFindings?: number;
  changedLines?: number;
  links: Array<{ label: string; url: string }>;
  /** Parts that could not be read, such as the pipeline when the host did not answer. */
  missing: string[];
  generatedAt: string;
};

export type HandoverSections = Record<string, boolean>;

export type HandoverWords = {
  title: (title: string, mark: string) => string;
  goal: string;
  noGoal: string;
  state: string;
  left: string;
  nothingLeft: string;
  run: string;
  noRun: string;
  risks: string;
  noRisks: string;
  links: string;
  commits: (count: number) => string;
  files: (count: number, added: number, removed: number) => string;
  pipeline: (status: string) => string;
  approvals: (have: number, need: number) => string;
  approvalsOpen: string;
  conflicts: string;
  draft: string;
  mergeable: string;
  openThreads: (count: number) => string;
  noOpenThreads: string;
  failingChecks: (names: string) => string;
  unchecked: (count: number) => string;
  uncommitted: (count: number) => string;
  unpushed: (count: number) => string;
  reviewFindings: (count: number) => string;
  bigChange: (lines: number) => string;
  aheadBehind: (ahead: number, behind: number) => string;
  behindRemote: (behind: number) => string;
  branch: string;
  linkedRequests: string;
  children: (done: number, total: number) => string;
  stateIssue: (state: string, assignee: string) => string;
  unassigned: string;
  missing: string;
  generated: (when: string) => string;
};

const BIG_CHANGE = 1500;
const MAX_LIST = 8;

/** The text cut to a length at a word, with an ellipsis when something was left out. */
export function excerpt(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const edge = cut.lastIndexOf(' ');
  return `${(edge > max * 0.6 ? cut.slice(0, edge) : cut).trimEnd()}…`;
}

/** The open checklist lines (`- [ ] text`) of a description, outside code fences. */
export function uncheckedItems(description: string): string[] {
  const found: string[] = [];
  let fenced = false;
  for (const line of description.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    const match = /^\s*[-*+]\s+\[ \]\s+(.+)$/.exec(line);
    if (match) found.push(match[1].trim());
  }
  return found;
}

const RUN_HEADING =
  /^#{1,4}\s+.*\b(run|running|test|testing|develop|development|getting started|setup|set up|install|build|usage|quick ?start)\b/i;

/**
 * How to run and test a repo, from what it already says. It takes the code blocks that sit under a
 * README heading about running, testing or setup, and the useful scripts of `package.json`.
 */
export function extractHints(
  readme: string | null,
  packageJson: string | null
): { snippets: string[]; scripts: string[] } {
  const snippets: string[] = [];
  if (readme) {
    let inRun = false;
    let fence: { keep: boolean; lines: string[] } | null = null;
    for (const line of readme.split('\n')) {
      if (fence === null && /^#{1,6}\s/.test(line)) {
        inRun = RUN_HEADING.test(line);
        continue;
      }
      if (/^\s*(```|~~~)/.test(line)) {
        if (fence === null) {
          fence = { keep: inRun, lines: [] };
        } else {
          const text = fence.lines.join('\n').trim();
          if (fence.keep && text && snippets.length < 4) {
            snippets.push(text.split('\n').slice(0, 10).join('\n'));
          }
          fence = null;
        }
        continue;
      }
      if (fence?.keep) fence.lines.push(line);
    }
  }
  const scripts: string[] = [];
  if (packageJson) {
    try {
      const parsed = JSON.parse(packageJson) as { scripts?: Record<string, string> };
      for (const name of ['dev', 'start', 'test', 'build', 'lint', 'typecheck']) {
        const command = parsed.scripts?.[name];
        if (command) scripts.push(`${name}: ${command}`);
      }
    } catch {
      // A package.json that does not parse has no hints to give.
    }
  }
  return { snippets, scripts };
}

const section = (heading: string, lines: string[]) => [`## ${heading}`, '', ...lines, ''];

/** Which sections are on. A section is on unless the setting says `false`. */
export const sectionOn = (sections: HandoverSections, id: string) => sections[id] !== false;

/**
 * The handover note as markdown, from facts and nothing else. It needs no model and no network, so
 * it works offline and with AI off. The same facts always give the same text.
 */
export function buildHandover(
  facts: HandoverFacts,
  sections: HandoverSections,
  words: HandoverWords
): string {
  const out: string[] = [`# ${words.title(facts.title, facts.mark)}`, ''];

  if (sectionOn(sections, 'goal')) {
    out.push(...section(words.goal, [facts.description.trim() || words.noGoal]));
  }

  if (sectionOn(sections, 'state')) {
    const lines: string[] = [];
    if (facts.branch) {
      lines.push(
        `- ${words.branch}: \`${facts.branch}\`${facts.target ? ` → \`${facts.target}\`` : ''}`
      );
    }
    if (facts.issue) {
      lines.push(
        `- ${words.stateIssue(facts.issue.state, facts.issue.assignee ?? words.unassigned)}`
      );
      if (facts.issue.children && facts.issue.children.total > 0) {
        lines.push(`- ${words.children(facts.issue.children.done, facts.issue.children.total)}`);
      }
      for (const request of facts.issue.requests) {
        lines.push(`- ${words.linkedRequests}: ${request.mark} ${request.title}`);
      }
    }
    if (facts.state && facts.kind === 'request' && facts.state !== 'opened') {
      lines.push(`- ${facts.state}`);
    }
    if (facts.draft) lines.push(`- ${words.draft}`);
    if (facts.commits && facts.commits.length > 0) {
      lines.push(`- ${words.commits(facts.commits.length)}:`);
      for (const commit of facts.commits.slice(0, MAX_LIST)) {
        lines.push(`  - \`${commit.shortSha}\` ${commit.title}`);
      }
      if (facts.commits.length > MAX_LIST) lines.push(`  - …`);
    }
    if (facts.files) {
      lines.push(`- ${words.files(facts.files.count, facts.files.added, facts.files.removed)}`);
    }
    for (const step of facts.guide ?? []) {
      lines.push(`  - **${step.title}**: ${excerpt(step.summary, 160)}`);
    }
    if (facts.pipeline !== undefined) {
      if (facts.pipeline) lines.push(`- ${words.pipeline(facts.pipeline.status)}`);
    }
    if (facts.approvals) {
      lines.push(
        `- ${
          facts.approvals.need === 0 && facts.approvals.have === 0
            ? words.approvalsOpen
            : words.approvals(facts.approvals.have, facts.approvals.need)
        }`
      );
    }
    if (facts.openThreads) {
      lines.push(
        `- ${
          facts.openThreads.length > 0
            ? words.openThreads(facts.openThreads.length)
            : words.noOpenThreads
        }`
      );
    }
    if (facts.hasConflicts) lines.push(`- ${words.conflicts}`);
    else if (facts.mergeable && !facts.pipeline?.failed.length) lines.push(`- ${words.mergeable}`);
    if (facts.ahead || facts.behind) {
      lines.push(`- ${words.aheadBehind(facts.ahead ?? 0, facts.behind ?? 0)}`);
    }
    out.push(...section(words.state, lines.length > 0 ? lines : [words.nothingLeft]));
  }

  if (sectionOn(sections, 'left')) {
    const lines: string[] = [];
    const open = facts.openThreads ?? [];
    if (open.length > 0) {
      lines.push(`- ${words.openThreads(open.length)}:`);
      for (const thread of open.slice(0, MAX_LIST)) {
        lines.push(`  - ${thread.where}, ${thread.author}: "${excerpt(thread.excerpt, 110)}"`);
      }
      if (open.length > MAX_LIST) lines.push('  - …');
    }
    if (facts.pipeline && facts.pipeline.failed.length > 0) {
      lines.push(`- ${words.failingChecks(facts.pipeline.failed.join(', '))}`);
    }
    const unchecked = uncheckedItems(facts.description);
    if (unchecked.length > 0) {
      lines.push(`- ${words.unchecked(unchecked.length)}:`);
      for (const item of unchecked.slice(0, MAX_LIST)) lines.push(`  - [ ] ${item}`);
    }
    if (facts.uncommitted) lines.push(`- ${words.uncommitted(facts.uncommitted)}`);
    if (facts.unpushed) lines.push(`- ${words.unpushed(facts.unpushed)}`);
    if (facts.issue?.children && facts.issue.children.done < facts.issue.children.total) {
      lines.push(`- ${words.children(facts.issue.children.done, facts.issue.children.total)}`);
    }
    out.push(...section(words.left, lines.length > 0 ? lines : [words.nothingLeft]));
  }

  if (sectionOn(sections, 'run')) {
    const lines: string[] = [];
    const hints = facts.hints;
    if (hints && hints.scripts.length > 0) {
      lines.push('```', ...hints.scripts, '```');
    }
    for (const snippet of hints?.snippets ?? []) lines.push('```', snippet, '```');
    out.push(...section(words.run, lines.length > 0 ? lines : [words.noRun]));
  }

  if (sectionOn(sections, 'risks')) {
    const lines: string[] = [];
    if (facts.hasConflicts) lines.push(`- ${words.conflicts}`);
    if (facts.pipeline && facts.pipeline.failed.length > 0) {
      lines.push(`- ${words.failingChecks(facts.pipeline.failed.join(', '))}`);
    }
    if (facts.changedLines && facts.changedLines >= BIG_CHANGE) {
      lines.push(`- ${words.bigChange(facts.changedLines)}`);
    }
    if (facts.reviewFindings) lines.push(`- ${words.reviewFindings(facts.reviewFindings)}`);
    if (facts.behind) lines.push(`- ${words.behindRemote(facts.behind)}`);
    out.push(...section(words.risks, lines.length > 0 ? lines : [words.noRisks]));
  }

  if (sectionOn(sections, 'links') && facts.links.length > 0) {
    out.push(
      ...section(
        words.links,
        facts.links.map((link) => `- [${link.label}](${link.url})`)
      )
    );
  }

  if (facts.missing.length > 0) out.push(`_${words.missing}: ${facts.missing.join(', ')}._`, '');
  out.push(`_${words.generated(facts.generatedAt)}_`, '');
  return out.join('\n');
}
