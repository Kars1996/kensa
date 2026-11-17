const UNITS: Array<[string, number]> = [
  ['y', 31_536_000],
  ['mo', 2_592_000],
  ['d', 86_400],
  ['h', 3_600],
  ['m', 60]
];

/** Short age such as `2 d` or `5 h`, from Unix seconds. */
export function formatAge(unixSeconds: number | null, now = Date.now()) {
  if (unixSeconds === null) return '';
  const seconds = Math.max(0, Math.floor(now / 1000 - unixSeconds));
  for (const [label, size] of UNITS) {
    if (seconds >= size) return `${Math.floor(seconds / size)} ${label}`;
  }
  return 'now';
}
