// No app imports, so `node --test src/lib/upload-names.test.mjs` can read this file.

/** Which uploads get a random name: none, only those with a generic name, or all of them. */
export type UploadNaming = 'off' | 'generic' | 'all';

// Names a paste, a screenshot tool or a camera gives. They say nothing about the picture.
const GENERIC = [
  /^(image|img|pasted[ _-]?image|clipboard|clipboard[ _-]?image|untitled|unnamed|file|photo|picture|capture|download|scan|blob)$/,
  /^(screenshot|screen[ _-]?shot|screen[ _-]?capture|screen[ _-]?recording|bildschirmfoto|captura de pantalla|capture d.écran)(?![a-z])/,
  /^(img|dsc|pxl|image)[_-]?\d+$/
];

/** The extension with its dot, in lower case. A name without one gives an empty string. */
export function extensionOf(name: string): string {
  const match = /(\.[A-Za-z0-9]{1,8})$/.exec(name);
  return match ? match[1].toLowerCase() : '';
}

/** Whether a file name is one of the generic names, such as `image.png` or `Screenshot 2026-…`. */
export function isGenericName(name: string): boolean {
  const ext = extensionOf(name);
  const base = name
    .slice(0, name.length - ext.length)
    .trim()
    .toLowerCase();
  // A copy number does not make a name meaningful: `image (1)`, `Untitled 3`.
  const plain = base.replace(/(?:[\s_-]*\(\d+\)|[\s_-]+\d+)$/, '');
  return GENERIC.some((pattern) => pattern.test(base) || pattern.test(plain));
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** A short random id of lower case letters and digits. */
export function randomId(length = 8): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => ALPHABET[byte % ALPHABET.length]).join('');
}

/**
 * The name to upload under. A random id keeps the original extension. `id` is injected for tests.
 */
export function uploadName(name: string, mode: UploadNaming, id: () => string = randomId): string {
  if (mode === 'off') return name;
  if (mode === 'generic' && !isGenericName(name)) return name;
  return `${id()}${extensionOf(name)}`;
}
