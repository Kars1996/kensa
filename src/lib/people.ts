/** GitLab dates are ISO text. The age helper takes Unix seconds. */
export function toUnixSeconds(iso: string) {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? null : time / 1000;
}

type Named = { id: string; name: string; username: string };

/** Lower case and without accents, so "zoe" finds "Zoë". */
function foldText(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * People for a picker that has a loaded roster and also asks the host: the roster people who match
 * every typed word come first and show at once, then the host's answer adds the rest.
 */
export function searchedPeople<T extends Named>(roster: T[], found: T[], text: string): T[] {
  const words = foldText(text)
    .split(/[\s,]+/)
    .filter(Boolean);
  const seen = new Set<string>();
  return [
    ...roster.filter((person) => {
      const haystack = foldText(`${person.name} ${person.username}`);
      return words.every((word) => haystack.includes(word));
    }),
    ...found
  ].filter((person) => {
    const key = person.id.toLowerCase();
    return !seen.has(key) && seen.add(key);
  });
}
