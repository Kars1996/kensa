import { formatMoment, relativeAge } from '@/lib/display';

/** A full commit hash cut to the six characters people read. Other text is left alone. */
export function shortenHashes(text: string) {
  return text.replace(/\b[0-9a-f]{40}\b/g, (hash) => hash.slice(0, 6));
}

/** Short age such as `2 d` or `5 h`, from Unix seconds. It stays relative, for use in "2 d ago". */
export function formatAge(unixSeconds: number | null, now = Date.now()) {
  return unixSeconds === null ? '' : relativeAge(unixSeconds, now);
}

/** A moment as the person chose to read it in Settings: relative, absolute or both. */
export function formatWhen(unixSeconds: number | null, now = Date.now()) {
  return unixSeconds === null ? '' : formatMoment(unixSeconds, undefined, now);
}

/** Like `formatWhen`, with words round the relative part, such as "2 d ago". */
export function formatAgo(unixSeconds: number | null, wrap: (age: string) => string) {
  return unixSeconds === null ? '' : formatMoment(unixSeconds, wrap);
}

/**
 * When something happened, as a comment shows it: `2 d ago` or a full local date and time.
 * `null` gives an empty text.
 */
export function formatCommentTime(unixSeconds: number | null, mode: 'relative' | 'absolute') {
  if (unixSeconds === null) return '';
  if (mode === 'absolute') {
    return new Date(unixSeconds * 1000).toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }
  const age = formatAge(unixSeconds);
  return age === 'now' ? age : `${age} ago`;
}

/** Up to two capital letters for a name, for a small avatar. `Ada Lovelace` gives `AL`. */
export function initials(name: string) {
  const words = name
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (words.length === 0) return '?';
  const letters =
    words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[words.length - 1][0];
  return letters.toUpperCase();
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
