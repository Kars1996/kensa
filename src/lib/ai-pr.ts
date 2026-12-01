import { skippedNote, trimForAi, type PreparedDiff } from '@/lib/ai-input';
import type { CommitInfo } from '@/lib/bindings.gen';

import type { SETTING_DEFAULTS } from '@/constants/settings';

export type PrStyle = (typeof SETTING_DEFAULTS)['prAiStyle'];
export type PrTweak = 'shorter' | 'detail' | null;

export const PR_SYSTEM = `You write the title and description of a pull request (or merge request) for a developer who will read and edit it before sending.
You are given the commit messages, a summary of the diff, the repository's pull request template if it has one, and linked work items.
Reply with one JSON object and nothing else: {"title": string, "description": string}.
Rules:
- The title is one line, under 72 characters, in the imperative mood, with no trailing full stop and no issue number unless a work item is linked.
- The description is markdown. Say what changed and why. Never invent a reason, a test, a ticket or a result that you were not shown.
- If a template is given, the description must be that template filled in: keep every heading, comment and checkbox in the same order. Tick a checkbox only when the commits or the diff clearly show it is true. Leave a section the change does not touch as "N/A", never delete it.
- Files listed as not shown to you were changed but you have not seen them. Do not guess what they contain.
- No praise, no filler, no emoji.`;

type Input = {
  branch: string;
  target: string;
  /** Oldest first. */
  commits: CommitInfo[];
  diff: PreparedDiff;
  template: string | null;
  workItems: Array<{ key: string; title: string }>;
  style: PrStyle;
  language: string;
  testPlan: boolean;
  noFileList: boolean;
  tweak: PrTweak;
  /** What the user has written already, so a regenerate can keep their direction. */
  current?: { title: string; description: string } | null;
};

const MAX_COMMITS = 40;

function styleRules(style: PrStyle, testPlan: boolean, noFileList: boolean): string {
  const rules: string[] = [];
  if (style === 'concise') {
    rules.push('Keep the description to a short paragraph or at most five bullet points.');
  } else if (style === 'detailed') {
    rules.push(
      'Write a summary, then a "Why" paragraph when the commits give a reason, then the notable changes as bullets.'
    );
  } else {
    rules.push(
      'Fill in the template only. Add no section of your own, and no text outside the template.'
    );
  }
  if (testPlan) {
    rules.push(
      'Include a "Test plan" section that lists only checks the commits or the diff show were done or added; if none, write that no tests were shown.'
    );
  }
  if (noFileList) {
    rules.push('Never list changed files or paths as a list. Describe behaviour, not files.');
  }
  return rules.join('\n');
}

/** Everything the model sees. Output is trimmed of secrets and home paths, and long diffs are cut. */
export function buildPrPrompt(input: Input): string {
  const commits = input.commits.slice(-MAX_COMMITS);
  const commitText = commits
    .map((commit) => {
      const body = trimForAi(commit.body, 700);
      return body
        ? `- ${trimForAi(commit.summary, 200)}\n  ${body.replace(/\n/g, '\n  ')}`
        : `- ${trimForAi(commit.summary, 200)}`;
    })
    .join('\n');
  const parts = [
    `Branch: ${input.branch} into ${input.target}`,
    `Write the title and description in ${input.language.trim() || 'English'}.`,
    styleRules(input.style, input.testPlan, input.noFileList),
    input.tweak === 'shorter'
      ? 'Make it clearly shorter than a normal answer: drop everything that is not needed to review the change.'
      : input.tweak === 'detail'
        ? 'Give more detail than a normal answer: explain the reasoning and the notable parts of the change.'
        : '',
    input.workItems.length > 0
      ? `Linked work items:\n${input.workItems.map((item) => `${item.key}: ${trimForAi(item.title, 200)}`).join('\n')}`
      : '',
    `Commits (oldest first${input.commits.length > MAX_COMMITS ? `, the last ${MAX_COMMITS} of ${input.commits.length}` : ''}):\n${commitText || '(none)'}`,
    input.template ? `Template to fill in:\n${input.template}` : '',
    skippedNote(input.diff.skipped),
    input.diff.text
      ? `Diff (${input.diff.files} files, ${input.diff.changedLines} changed lines):\n${trimForAi(input.diff.text, 40_000)}`
      : '',
    input.current && (input.current.title || input.current.description)
      ? `The developer has already written this. Keep what is right and improve the rest:\nTitle: ${input.current.title}\n${trimForAi(input.current.description, 3000)}`
      : ''
  ];
  return parts.filter(Boolean).join('\n\n');
}
