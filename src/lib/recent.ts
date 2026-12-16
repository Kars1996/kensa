/** The list with `id` first, once, and no longer than `max`. */
export function pushRecent(list: string[], id: string, max = 8): string[] {
  return [id, ...list.filter((item) => item !== id)].slice(0, max);
}
