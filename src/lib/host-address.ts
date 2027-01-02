/**
 * Whether an address is on a host. The character after the base decides, so
 * `https://git.example.com.evil.net` is not on `https://git.example.com`.
 */
export function isOnHost(url: string, baseUrl: string): boolean {
  if (url.startsWith('/')) return !url.startsWith('//');
  const base = baseUrl.replace(/\/+$/, '');
  if (base === '' || !url.startsWith(base)) return false;
  return /^([/?#]|$)/.test(url.slice(base.length));
}
