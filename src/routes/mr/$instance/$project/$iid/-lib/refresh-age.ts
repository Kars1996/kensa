/**
 * How long ago a refresh finished, as short text: `just now` for the first minute, then `2m ago`,
 * `3h ago` and `4d ago`. Times are in milliseconds. A time in the future counts as just now.
 */
export function refreshAge(at: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.floor((now - at) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
