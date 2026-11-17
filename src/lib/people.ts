/** Two letters for an avatar when there is no picture. */
export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const letters =
    parts.length === 1 ? parts[0].slice(0, 2) : parts[0][0] + parts[parts.length - 1][0];
  return letters.toUpperCase();
}

/** GitLab dates are ISO text. The age helper takes Unix seconds. */
export function toUnixSeconds(iso: string) {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? null : time / 1000;
}
