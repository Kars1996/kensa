import { useSyncExternalStore } from 'react';

import type { QueryClient } from '@tanstack/react-query';
import { listen } from '@tauri-apps/api/event';

import { stripAnsi } from '@/lib/ansi';
import type { GitRun } from '@/lib/bindings.gen';
import { commands, describeError } from '@/lib/ipc';
import { chime, notifyPlain, read } from '@/lib/notify';

import { COPY } from '@/constants';

export type GitOp = 'commit' | 'push' | 'pull';

/** What can change between one try of an operation and the next. */
export type RunFlags = {
  noVerify: boolean;
  forceWithLease: boolean;
  setUpstream: boolean;
  rebase: boolean;
};

export const NO_FLAGS: RunFlags = {
  noVerify: false,
  forceWithLease: false,
  setUpstream: false,
  rebase: false
};

/** Everything needed to run an operation again, with other flags. */
export type RunSpec = {
  op: GitOp;
  exec: (opId: string, flags: RunFlags) => Promise<GitRun>;
  flags: RunFlags;
  /** The paths that were staged when it started, to tell which files a hook changed. */
  stagedBefore: string[];
  /** Refreshes what an operation can change. Called when it ends. */
  refresh?: () => unknown;
};

export type LiveLine = { stream: string; text: string };

/** The payload of the `git-progress` event the core sends while an operation runs. */
type GitProgress = { opId: string; lines: LiveLine[] };

export type LiveRun = {
  id: string;
  spec: RunSpec;
  startedAt: number;
  endedAt: number | null;
  lines: LiveLine[];
  /** Grows with each batch of lines, so a view can tell that the list changed. */
  version: number;
  result: GitRun | null;
  /** Set when the core could not even start the operation. */
  error: string | null;
};

type RepoRuns = { run: LiveRun | null; open: boolean };

const EMPTY: RepoRuns = { run: null, open: false };
const states = new Map<number, RepoRuns>();
const byOp = new Map<string, number>();
const listeners = new Set<() => void>();
const dismissTimers = new Map<number, ReturnType<typeof setTimeout>>();
let listening = false;

function emit() {
  for (const listener of listeners) listener();
}

function patch(repoId: number, next: Partial<RepoRuns>) {
  states.set(repoId, { ...(states.get(repoId) ?? EMPTY), ...next });
  emit();
}

function ensureListener() {
  if (listening) return;
  listening = true;
  void listen<GitProgress>('git-progress', (event) => {
    const repoId = byOp.get(event.payload.opId);
    const state = repoId === undefined ? undefined : states.get(repoId);
    if (repoId === undefined || !state?.run || state.run.id !== event.payload.opId) return;
    state.run.lines.push(...event.payload.lines);
    // A new run object each batch, so views see a change. The lines array is shared.
    patch(repoId, { run: { ...state.run, version: state.run.version + 1 } });
  });
}

/** The newest run of a repo, and whether its panel is open. */
export function useGitRun(repoId: number): RepoRuns {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => states.get(repoId) ?? EMPTY
  );
}

export const isRunning = (state: RepoRuns) =>
  state.run !== null && state.run.result === null && state.run.error === null;

/** How the panel behaves for a repo: the repo's own choice, then the general setting. */
export function panelMode(queryClient: QueryClient, repoId: number): 'always' | 'failure' {
  const own = read(queryClient, 'gitRepoChoices')[String(repoId)]?.panel;
  return own ?? read(queryClient, 'gitChecksPanel');
}

/** Whether hooks are skipped by default for a repo. Off unless the user turned it on. */
export function skipsHooks(queryClient: QueryClient, repoId: number): boolean {
  const own = read(queryClient, 'gitRepoChoices')[String(repoId)]?.noVerify;
  return own ?? read(queryClient, 'gitNoVerifyDefault');
}

export function setPanelOpen(repoId: number, open: boolean) {
  patch(repoId, { open });
}

export function dismissRun(repoId: number) {
  const timer = dismissTimers.get(repoId);
  if (timer) clearTimeout(timer);
  const run = states.get(repoId)?.run;
  if (run) byOp.delete(run.id);
  states.set(repoId, EMPTY);
  emit();
}

export function cancelRun(repoId: number) {
  const run = states.get(repoId)?.run;
  if (run && run.result === null) void commands.cancelGitOp(run.id);
}

/** Say that a long operation ended, when the user is looking at something else. */
function notifyEnd(queryClient: QueryClient, op: GitOp, result: GitRun | null) {
  if (typeof document === 'undefined' || document.hasFocus()) return;
  if (!result || result.outcome === 'cancelled') return;
  const copy = COPY.gitChecks.notify;
  const ok = result.outcome === 'passed';
  void notifyPlain(queryClient, ok ? copy.done[op] : copy.failed[op], result.branch ?? '');
}

/** Whether hooks ran during an operation: a husky, lint-staged or pre-commit step, or a run that took a while. */
function ranChecks(result: GitRun) {
  if (result.elapsedMs >= 4000) return true;
  return /husky|lint-staged|pre-push|pre-commit|\[STARTED\]|hook/i.test(result.output);
}

/** The sound for a push that went through, so a long wait on checks ends with something to hear. */
function chimeForPush(queryClient: QueryClient, op: GitOp, result: GitRun | null) {
  if (op !== 'push' || result?.outcome !== 'passed') return;
  const mode = read(queryClient, 'gitPushSound');
  if (mode === 'always' || (mode === 'checks' && ranChecks(result)))
    chime(queryClient, 'push', true);
}

/**
 * Run a commit, push or pull with its hooks. Output streams into the panel while it runs. The
 * result is returned even when a hook failed, because a failed hook is an outcome and not a crash.
 */
export async function startRun(
  queryClient: QueryClient,
  repoId: number,
  spec: RunSpec
): Promise<GitRun | null> {
  const current = states.get(repoId);
  if (current && isRunning(current)) return null;
  ensureListener();
  const previous = current?.run;
  if (previous) byOp.delete(previous.id);
  const timer = dismissTimers.get(repoId);
  if (timer) clearTimeout(timer);

  const id = crypto.randomUUID();
  const run: LiveRun = {
    id,
    spec,
    startedAt: Date.now(),
    endedAt: null,
    lines: [],
    version: 0,
    result: null,
    error: null
  };
  byOp.set(id, repoId);
  patch(repoId, { run, open: panelMode(queryClient, repoId) === 'always' });

  let result: GitRun | null = null;
  let error: string | null = null;
  try {
    result = await spec.exec(id, spec.flags);
  } catch (failure) {
    error = describeError(failure);
  }
  const live = states.get(repoId)?.run;
  if (!live || live.id !== id) return result;
  // The core sends every line it kept in the result. Lines that never arrived as events are filled in.
  if (result && live.lines.length === 0 && result.output) {
    live.lines.push(...result.output.split('\n').map((text) => ({ stream: 'out', text })));
  }
  const failed = error !== null || (result !== null && result.outcome !== 'passed');
  const hasOutput = (result?.output ?? '').trim().length > 0;
  patch(repoId, {
    run: { ...live, endedAt: Date.now(), result, error, version: live.version + 1 },
    // A failure always opens the panel. A pass stays as it was, so a quiet commit stays quiet.
    open:
      failed && result?.outcome !== 'cancelled'
        ? true
        : (states.get(repoId)?.open ?? false) && hasOutput
  });
  void spec.refresh?.();
  notifyEnd(queryClient, spec.op, result);
  chimeForPush(queryClient, spec.op, result);
  // A pass the user did not touch closes itself after a few seconds.
  if (!failed) {
    dismissTimers.set(
      repoId,
      setTimeout(() => {
        const state = states.get(repoId);
        if (state?.run?.id === id && state.run.result?.outcome === 'passed') dismissRun(repoId);
      }, 12_000)
    );
  }
  return result;
}

/** Run the same operation again, with some flags changed. */
export function rerun(queryClient: QueryClient, repoId: number, change: Partial<RunFlags>) {
  const run = states.get(repoId)?.run;
  if (!run) return Promise.resolve(null);
  return startRun(queryClient, repoId, { ...run.spec, flags: { ...run.spec.flags, ...change } });
}

/** `1:05` for 65 seconds. */
export function formatElapsed(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

type Draft = { summary: string; description: string; coAuthors: string[] };
const drafts = new Map<number, () => Draft>();

/** The commit box says where to read the message from, so a retry from the panel uses what is in the box now. */
export function setCommitDraft(repoId: number, read: (() => Draft) | null) {
  if (read) drafts.set(repoId, read);
  else drafts.delete(repoId);
}

export const latestDraft = (repoId: number) => drafts.get(repoId)?.();

/** The step a run is in now, read from the end of its output: a lint-staged task, a script or the last line. */
export function currentStep(lines: LiveLine[]): string | null {
  for (let index = lines.length - 1; index >= Math.max(0, lines.length - 40); index -= 1) {
    const text = stripAnsi(lines[index]?.text ?? '').trim();
    if (!text) continue;
    const started = /^\[STARTED\]\s+(.+)$/.exec(text);
    if (started?.[1]) return started[1];
    const script = /^[>$]\s+(.+)$/.exec(text);
    if (script?.[1] && !/^\S+@\S+\s/.test(script[1])) return script[1];
    const framework = /^(.+?)\.{4,}/.exec(text);
    if (framework?.[1]) return framework[1];
  }
  const last = [...lines].reverse().find((line) => stripAnsi(line.text).trim() !== '');
  const text = stripAnsi(last?.text ?? '').trim();
  return text ? (text.length > 70 ? `${text.slice(0, 69)}…` : text) : null;
}
