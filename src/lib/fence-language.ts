/**
 * The highlighter language for the tag of a code fence. `formats` maps file extensions to
 * languages. A tag can be a language (`rust`) or an extension (`rs`). Anything else is plain text,
 * so an unknown tag never breaks the highlighter.
 */
export function fenceLanguage(
  tag: string,
  formats: Readonly<Record<string, string | undefined>>
): string {
  const name = tag.trim().toLowerCase();
  if (name === '') return 'text';
  if (Object.values(formats).includes(name)) return name;
  return (Object.hasOwn(formats, name) ? formats[name] : undefined) ?? 'text';
}
