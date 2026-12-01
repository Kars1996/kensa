import type { QueryClient } from '@tanstack/react-query';

import { stripAnsi } from '@/lib/ansi';
import { read } from '@/lib/notify';

import { COPY } from '@/constants';

const LOCKFILES =
  /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|Gemfile\.lock|poetry\.lock|Pipfile\.lock|composer\.lock|go\.sum|gradle\.lockfile|packages\.lock\.json|pubspec\.lock|Podfile\.lock|flake\.lock|uv\.lock)$/;
const MINIFIED = /\.(min\.(js|css)|map|bundle\.js)$/;
const BINARY =
  /\.(png|jpe?g|gif|webp|avif|ico|icns|bmp|tiff?|svgz|pdf|zip|gz|tgz|7z|rar|jar|war|exe|dll|so|dylib|bin|wasm|class|pyc|woff2?|ttf|otf|eot|mp[34]|mov|webm|wav|ogg|psd|sketch|fig|sqlite3?|db|parquet|onnx|pt|ckpt)$/i;
const GENERATED =
  /(^|\/)(dist|build|out|node_modules|vendor|target|\.next|coverage|__generated__|generated)\/|(\.gen\.[a-z]+|\.generated\.[a-z]+|\.pb\.go|_pb2\.py|\.snap)$/;

export type Skipped = {
  name: string;
  why: 'lockfile' | 'binary' | 'minified' | 'generated';
  added: number;
  removed: number;
};

export type PreparedDiff = {
  /** The diff to send: only the files worth a model's attention, long ones cut. */
  text: string;
  /** Files left out, by name with their line counts only. */
  skipped: Skipped[];
  /** How many changed lines are in what is sent. */
  changedLines: number;
  files: number;
  /** A reason to refuse, when the change is too big to trust a model with. */
  tooBig: string | null;
};

/** Longest a single file's diff may be before it is cut. */
const MAX_FILE_LINES = 400;

function whyIgnore(path: string, body: string): Skipped['why'] | null {
  if (LOCKFILES.test(path)) return 'lockfile';
  if (/^(Binary files .* differ|GIT binary patch)/m.test(body) || BINARY.test(path))
    return 'binary';
  if (MINIFIED.test(path)) return 'minified';
  if (GENERATED.test(path)) return 'generated';
  // A very long line is minified code or data, not something to read.
  if (/^[+-].{1500,}$/m.test(body)) return 'minified';
  return null;
}

/**
 * Get a patch ready for a model. Lockfiles, binaries, minified and generated files add cost and no
 * insight, so they are named but not sent. A long file is cut. A change that is still huge is
 * refused, because a model reading a diff that big skims it and a summary of it would mislead.
 */
export function prepareDiff(
  queryClient: QueryClient,
  patch: string,
  maxLines = read(queryClient, 'aiMaxLines')
): PreparedDiff {
  const parts = patch.split(/^(?=diff --git )/m).filter((part) => part.startsWith('diff --git '));
  const skipped: Skipped[] = [];
  const kept: string[] = [];
  let changedLines = 0;
  for (const part of parts) {
    const path = /^diff --git a\/.+? b\/(.+)$/m.exec(part)?.[1] ?? '';
    const lines = part.split('\n');
    const added = lines.filter((line) => line.startsWith('+') && !line.startsWith('+++')).length;
    const removed = lines.filter((line) => line.startsWith('-') && !line.startsWith('---')).length;
    const why = whyIgnore(path, part);
    if (why) {
      skipped.push({ name: path, why, added, removed });
      continue;
    }
    changedLines += added + removed;
    kept.push(
      lines.length > MAX_FILE_LINES
        ? `${lines.slice(0, MAX_FILE_LINES).join('\n')}\n… (${lines.length - MAX_FILE_LINES} more lines of this file left out)\n`
        : part
    );
  }
  const tooBig =
    changedLines > maxLines
      ? COPY.aiInput.tooManyLines(changedLines, maxLines)
      : kept.length > 150
        ? COPY.aiInput.tooManyFiles(kept.length)
        : null;
  return { text: kept.join(''), skipped, changedLines, files: kept.length, tooBig };
}

/** Why a path is not worth showing to a model, or `null` when it is. The same rule `prepareDiff` uses. */
export function aiSkipReason(path: string): Skipped['why'] | null {
  return whyIgnore(path, '');
}

// Home folders become `~`, so a user name does not leave the machine.
const HOME_PATH = /(?:[A-Za-z]:[\\/]+Users[\\/]+|\/Users\/|\/home\/)[^\\/\s'")]+/g;
const SECRETS: Array<[RegExp, string]> = [
  [/\b(?:ghp|gho|ghu|ghs|ghr|github_pat)_[A-Za-z0-9_]{20,}/g, '***'],
  [/\bglpat-[\w-]{16,}/g, '***'],
  [/\bxox[abprs]-[\w-]{10,}/g, '***'],
  [/\bsk-[A-Za-z0-9_-]{20,}/g, '***'],
  [/\bAKIA[0-9A-Z]{16}\b/g, '***'],
  [/\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{5,}/g, '***'],
  [/(Bearer|Basic)\s+[\w.~+/=-]{16,}/gi, '$1 ***'],
  [/:\/\/[^/\s:@]+:[^/\s@]+@/g, '://***@'],
  [
    /\b([\w-]*(?:password|passwd|secret|token|api[_-]?key|private[_-]?key)[\w-]*)\s*([=:])\s*\S+/gi,
    '$1$2 ***'
  ],
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b/g, '<email>']
];
const NOISE =
  /^(?:remote: )?(?:Enumerating|Counting|Compressing|Writing|Resolving|Delta compression|Total \d+)/;

/**
 * Get hook or git output ready for a model. Colours, progress noise, repeated lines, home folders
 * and anything that looks like a secret are removed. The end is kept, because that is where the
 * failure is.
 */
export function trimForAi(text: string, maxChars = 9000) {
  const lines = stripAnsi(text)
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => !NOISE.test(line));
  const unique: string[] = [];
  let repeats = 0;
  for (const line of lines) {
    if (line === unique[unique.length - 1] && line.trim() !== '') {
      repeats += 1;
      continue;
    }
    if (repeats > 0) unique.push(`… (previous line repeated ${repeats} more times)`);
    repeats = 0;
    unique.push(line);
  }
  let cleaned = unique.join('\n').replace(HOME_PATH, '~');
  for (const [pattern, replacement] of SECRETS) cleaned = cleaned.replace(pattern, replacement);
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n').trim();
  if (cleaned.length <= maxChars) return cleaned;
  const tail = cleaned.slice(cleaned.length - maxChars);
  return `… (earlier output left out)\n${tail.slice(tail.indexOf('\n') + 1)}`;
}

/** A line for the prompt that names what was left out, so the model knows it is not seeing it all. */
export function skippedNote(skipped: Skipped[]) {
  if (skipped.length === 0) return '';
  return `Files changed but not shown to you (${skipped.length}). Do not guess their contents:\n${skipped
    .map((file) => `${file.name} (${file.why}, +${file.added} -${file.removed})`)
    .join('\n')}`;
}
