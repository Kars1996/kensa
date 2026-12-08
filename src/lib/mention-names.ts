import { mentionKey, type MentionHost, type MentionPerson } from '@/lib/mention-model';

// People Kensa has seen, for the life of the app: found by a search, picked, or read from a
// request. A mention in saved text only holds an id on Azure DevOps, so this is where its name comes
// from, and it is the "local first" list a mention popup shows before the host answers.
const known = new Map<string, MentionPerson & { host: MentionHost }>();

const keyOf = (host: MentionHost, person: MentionPerson) =>
  `${host}:${mentionKey(host, host === 'azure' ? person.id : person.username)}`;

export function rememberPeople(host: MentionHost, people: MentionPerson[]) {
  for (const person of people) known.set(keyOf(host, person), { ...person, host });
}

/** The display name of a mention key, when the person was seen. */
export function nameOfMention(host: MentionHost, key: string): string | undefined {
  return known.get(`${host}:${key}`)?.name;
}

/** Known people of a host whose name or sign-in name has every word typed, without accents. */
export function knownPeople(host: MentionHost, query: string, limit = 8): MentionPerson[] {
  const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const words = fold(query).split(/\s+/).filter(Boolean);
  const out: MentionPerson[] = [];
  for (const person of known.values()) {
    if (person.host !== host) continue;
    const text = fold(`${person.name} ${person.username}`);
    if (words.every((word) => text.includes(word))) out.push(person);
    if (out.length >= limit) break;
  }
  return out;
}
