const UNITS: Array<[string, number]> = [
  ['y', 31_536_000],
  ['mo', 2_592_000],
  ['d', 86_400],
  ['h', 3_600],
  ['m', 60]
];

/** Short age such as `2 d` or `5 h`, from Unix seconds. */
/** A full commit hash cut to the six characters people read. Other text is left alone. */
export function shortenHashes(text: string) {
  return text.replace(/\b[0-9a-f]{40}\b/g, (hash) => hash.slice(0, 6));
}

export function formatAge(unixSeconds: number | null, now = Date.now()) {
  if (unixSeconds === null) return '';
  const seconds = Math.max(0, Math.floor(now / 1000 - unixSeconds));
  for (const [label, size] of UNITS) {
    if (seconds >= size) return `${Math.floor(seconds / size)} ${label}`;
  }
  return 'now';
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}
