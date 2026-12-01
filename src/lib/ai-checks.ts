import { aiSkipReason, skippedNote, trimForAi, type Skipped } from '@/lib/ai-input';
import type { GitRun, ParsedChecks } from '@/lib/bindings.gen';
import { commands } from '@/lib/ipc';

export const CHECKS_SYSTEM = `You help a developer whose git commit, push, pull or git hook failed. You are given the end of the output, the hook and command names, the staged file names and a few lines of code around each reported error.
Answer in markdown with exactly these four headings, in this order, each as "### Heading":
### What failed
One or two plain sentences.
### Likely cause
The most probable reason, based only on what you were shown. Say so when you are not sure.
### Steps to fix
A numbered list in the order to do the steps. Put every command in a fenced code block, one command per block, ready to copy. Name the file and line for each code change.
### Safe to retry or skip?
Say whether running it again is safe, and whether skipping the hook with --no-verify is reasonable here or would hide a real problem.
Rules: never invent file contents or output you were not shown. If the output is not enough, say what to look at next. Keep it short. No praise, no filler.`;

/** A small, fast hash for the cache key. It only needs to tell two outputs apart. */
function hashText(text: string) {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) {
    hash = (hash * 33) ^ text.charCodeAt(index);
  }
  return (hash >>> 0).toString(36);
}

/** The cache key of an explanation: the same output of the same operation is asked about once. */
export function checksKey(run: GitRun) {
  return `checks:${run.op}:${hashText(`${run.hook ?? ''}|${trimForAi(run.output)}`)}`;
}

type Input = {
  repoId: number;
  run: GitRun;
  parsed: ParsedChecks | null;
  /** Paths staged for the commit. */
  staged: string[];
  /** Hooks the repo has for this operation, with their commands. */
  hooks: Array<{ name: string; commands: string[] }>;
};

/** At most this many reported locations get a window of code. */
const MAX_WINDOWS = 5;

/**
 * Build what the model sees. The output tail is trimmed of secrets and home paths. Code comes only
 * as a few lines around the first reported errors, never a whole file, and never from a file that
 * a model has no use for (lockfiles, generated code) or that may hold secrets.
 */
export async function buildChecksPrompt({ repoId, run, parsed, staged, hooks }: Input) {
  const output = trimForAi(run.output);
  const windows: string[] = [];
  const locations = (parsed?.locations ?? [])
    .filter((location) => location.line !== null && aiSkipReason(location.path) === null)
    .sort((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'))
    .slice(0, MAX_WINDOWS);
  for (const location of locations) {
    const lines = await commands
      .readContextLines(repoId, location.path, location.line ?? 1, 3)
      .catch(() => null);
    if (lines) {
      windows.push(
        `${trimForAi(location.path)}:${location.line} ${location.severity}: ${trimForAi(location.message)}\n${trimForAi(lines)}`
      );
    }
  }
  const skipped: Skipped[] = staged.flatMap((name) => {
    const why = aiSkipReason(name);
    return why ? [{ name, why, added: 0, removed: 0 }] : [];
  });
  const shownStaged = staged.filter((name) => aiSkipReason(name) === null).slice(0, 60);
  const prompt = [
    `Operation: git ${run.op}${run.hook ? `, failed in the ${run.hook} hook` : ''}`,
    run.exitCode !== null ? `Exit code: ${run.exitCode}` : `Outcome: ${run.outcome}`,
    run.failure ? `Classified by Kensa as: ${run.failure}` : '',
    parsed?.missingCommand ? `A hook could not find the command: ${parsed.missingCommand}` : '',
    hooks.length > 0
      ? `Hooks of this repo for this operation:\n${hooks
          .map(
            (hook) =>
              `${hook.name}: ${hook.commands.map((c) => trimForAi(c)).join(' ; ') || '(script)'}`
          )
          .join('\n')}`
      : '',
    shownStaged.length > 0 ? `Staged files (${staged.length}):\n${shownStaged.join('\n')}` : '',
    skippedNote(skipped),
    windows.length > 0 ? `Code around reported errors:\n\n${windows.join('\n\n')}` : '',
    `Output (end of it):\n${output}`
  ]
    .filter(Boolean)
    .join('\n\n');
  return prompt;
}
