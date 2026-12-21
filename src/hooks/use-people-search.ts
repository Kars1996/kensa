import { useQuery } from '@tanstack/react-query';

import { useDebounced } from '@/hooks/use-debounced';
import { prPeopleQuery } from '@/lib/pr-queries';

type Options = {
  /** GitHub searches the whole host and needs a few letters before it is asked. */
  minChars?: number;
};

/**
 * Ask the host who matches what is typed. Every person picker uses it, so each one finds people
 * the host knows and not only the ones a list already holds.
 */
export function usePeopleSearch(
  instanceId: number,
  project: string,
  query: string,
  { minChars = 0 }: Options = {}
) {
  const text = useDebounced(query.trim());
  const found = useQuery({
    ...prPeopleQuery(instanceId, project, text),
    enabled: text.length >= minChars
  });
  return {
    people: found.data ?? [],
    error: found.error,
    /** Typing has not settled or the host has not answered yet. */
    pending: found.isFetching || query.trim() !== text,
    /** Too few letters to ask the host. */
    short: text.length < minChars,
    text
  };
}
