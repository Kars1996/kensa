import type { LogFilter } from '@/lib/bindings.gen';

/** The filter part of the history page's search params. Empty fields are left out of the URL. */
export type FilterSearch = {
  q?: string;
  author?: string;
  path?: string;
  since?: string;
  until?: string;
  /** Only `current` is stored. All branches is the default. */
  scope?: 'current';
};

export type FilterField = 'query' | 'author' | 'path' | 'since' | 'until' | 'scope';

const text = (value: unknown) =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;

/** Read the filter fields of untrusted search params. A bad date is dropped. */
export function parseFilterSearch(search: Record<string, unknown>): FilterSearch {
  const day = (value: unknown) => {
    const given = text(value);
    return given && /^\d{4}-\d{2}-\d{2}$/.test(given) ? given : undefined;
  };
  return {
    q: text(search.q),
    author: text(search.author),
    path: text(search.path),
    since: day(search.since),
    until: day(search.until),
    scope: search.scope === 'current' ? 'current' : undefined
  };
}

/** The filter the Rust log command takes. */
export function toFilter(search: FilterSearch): LogFilter {
  return {
    scope: search.scope === 'current' ? 'current' : 'all',
    query: search.q ?? null,
    author: search.author ?? null,
    path: search.path ?? null,
    since: search.since ?? null,
    until: search.until ?? null
  };
}

/** Whether commits are hidden, which turns the graph into a flat list. Scope alone keeps it. */
export function hidesCommits(filter: LogFilter) {
  return Boolean(filter.query || filter.author || filter.path || filter.since || filter.until);
}

/** The search params with one field cleared, for the x on a chip. */
export function withoutField(search: FilterSearch, field: FilterField): FilterSearch {
  const next = { ...search };
  if (field === 'query') delete next.q;
  else delete next[field];
  return next;
}

/** The fields that are set, in the order the chips show them. */
export function activeFields(search: FilterSearch): FilterField[] {
  const fields: FilterField[] = [];
  if (search.q) fields.push('query');
  if (search.author) fields.push('author');
  if (search.path) fields.push('path');
  if (search.since) fields.push('since');
  if (search.until) fields.push('until');
  if (search.scope === 'current') fields.push('scope');
  return fields;
}
