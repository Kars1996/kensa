/** A small, fast hash (djb2, in base 36). It only needs to tell two texts apart, such as cache keys. */
export function hashText(text: string): string {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) hash = (hash * 33) ^ text.charCodeAt(index);
  return (hash >>> 0).toString(36);
}
