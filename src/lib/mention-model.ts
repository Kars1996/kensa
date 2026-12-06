// How a person is written in a comment on each host, and back. Pure, so it can be tested alone.

export type MentionHost = 'gitlab' | 'github' | 'azure';

/** A person a mention can name. `id` is the host's own (a GUID on Azure DevOps). */
export type MentionPerson = { id: string; name: string; username: string };

/** The scheme of a link that stands for a person in rendered markdown. The text after it is the key. */
export const MENTION_LINK_SCHEME = 'kensa-mention:';

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isGuid = (text: string) => GUID.test(text);

/** The sign-in name without the domain, which is what GitHub and GitLab take after the `@`. */
const handle = (username: string) => username.replace(/^@/, '').split('@')[0];

/** What goes into the markdown for a mention: `@name` on GitLab and GitHub, `@<id>` on Azure DevOps. */
export function mentionSyntax(host: MentionHost, person: MentionPerson): string {
  if (host === 'azure' && isGuid(person.id)) return `@<${person.id}>`;
  return `@${handle(person.username) || person.name}`;
}

/** The text a chip shows. */
export const mentionLabel = (person: { name: string; username: string }) =>
  `@${person.name || handle(person.username)}`;

/** The key a mention is looked up by: the GUID on Azure DevOps, the lower-case handle elsewhere. */
export const mentionKey = (host: MentionHost, text: string) =>
  host === 'azure' && isGuid(text) ? text.toLowerCase() : text.replace(/^@/, '').toLowerCase();

/** One mention at the start of a string, as the markdown of `host` writes it. */
export function readMention(host: MentionHost, src: string): { raw: string; key: string } | null {
  if (host === 'azure') {
    const match = /^@<([0-9a-f-]{36})>/i.exec(src);
    if (match && isGuid(match[1])) return { raw: match[0], key: match[1].toLowerCase() };
  }
  // A handle: letters, digits, dots, dashes and underscores, with `/` for a GitLab group path.
  const match = /^@([A-Za-z0-9_](?:[A-Za-z0-9_.-]*[A-Za-z0-9_])?(?:\/[A-Za-z0-9_.-]+)*)/.exec(src);
  return match ? { raw: match[0], key: match[1].toLowerCase() } : null;
}

/** Parts of a line that must stay as they are: code, links, pictures, autolinks and addresses. */
const PROTECTED = /(`[^`]*`|!?\[[^\]]*\]\([^)]*\)|<(?!\/?[0-9a-f-]{36}>)[^>]+>|https?:\/\/\S+)/i;

/** `@<guid>` (Azure DevOps) or `@handle`, after a space or a bracket so an email is not one. */
const ANY_MENTION =
  /(^|[\s([,;:"'])@(?:<([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>|([A-Za-z0-9_](?:[A-Za-z0-9_.-]*[A-Za-z0-9_])?(?:\/[A-Za-z0-9_.-]+)*))/gi;

/**
 * Turn mentions in markdown into links that Kensa shows as chips. `names` gives the display name of
 * a key; one with no name shows the handle. Code, existing links and addresses are left alone, and
 * so is an email address, since a handle must follow a space or a bracket.
 */
export function linkMentions(
  source: string,
  host: MentionHost,
  names: (key: string) => string | undefined
): string {
  let fenced = false;
  return source
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fenced = !fenced;
        return line;
      }
      if (fenced) return line;
      return line
        .split(PROTECTED)
        .map((part, index) => {
          if (index % 2 === 1) return part;
          return part.replace(ANY_MENTION, (match, before: string, id?: string, name?: string) => {
            if (id) {
              if (host !== 'azure') return match;
              const key = id.toLowerCase();
              return `${before}[@${names(key) ?? 'someone'}](${MENTION_LINK_SCHEME}${key})`;
            }
            return `${before}[@${name}](${MENTION_LINK_SCHEME}${(name ?? '').toLowerCase()})`;
          });
        })
        .join('');
    })
    .join('\n');
}

/** What an incomplete `@word` before the cursor asks for, or null when the cursor is not in one. */
export function mentionQuery(textBefore: string): { query: string; from: number } | null {
  const match = /(^|[\s([,;:"'])@([^\s@<>()[\]]{0,40})$/.exec(textBefore);
  if (!match) return null;
  return { query: match[2], from: textBefore.length - match[2].length - 1 };
}
