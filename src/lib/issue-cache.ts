import type { Issue } from '@/lib/bindings.gen';

/**
 * The issues inside one cached query value. A list is cached as a page (`{ issues, ... }`), a
 * request as a plain array, and some callers keep pages together. Anything else gives no issues,
 * so a change to a cache shape never breaks a reader that only wants rows.
 */
export function issuesFrom(data: unknown): Issue[] {
  if (Array.isArray(data)) return data as Issue[];
  if (data && typeof data === 'object') {
    const record = data as { issues?: unknown; pages?: unknown };
    if (Array.isArray(record.issues)) return record.issues as Issue[];
    if (Array.isArray(record.pages)) return record.pages.flatMap((page) => issuesFrom(page));
  }
  return [];
}

/** A list from a query that may still be loading, or hold another shape. */
export function asArray<T>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : [];
}
