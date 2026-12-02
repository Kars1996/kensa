import type { QueryClient } from '@tanstack/react-query';

import { read, write } from '@/lib/notify';

/** The saved caches of answers that have a setting of their own, so they do not push out the guide. */
type CacheSetting = 'judgeCache' | 'handoverCache';

/** A saved answer, or `null`. */
export function readCached(queryClient: QueryClient, setting: CacheSetting, key: string) {
  return read(queryClient, setting)[key] ?? null;
}

/** Save an answer. The oldest answers go first once there are more than `limit`. */
export function writeCached(
  queryClient: QueryClient,
  setting: CacheSetting,
  key: string,
  value: string,
  limit: number
) {
  const next = { ...read(queryClient, setting), [key]: value };
  const keys = Object.keys(next);
  for (const old of keys.slice(0, Math.max(0, keys.length - limit))) delete next[old];
  write(queryClient, setting, next);
}

/** Forget one saved answer. */
export function removeCached(queryClient: QueryClient, setting: CacheSetting, key: string) {
  const next = { ...read(queryClient, setting) };
  delete next[key];
  write(queryClient, setting, next);
}
