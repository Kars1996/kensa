/** The last part of a file path, for either kind of separator. `fallback` is for an empty result. */
export function fileNameOf(path: string, fallback = 'file'): string {
  return path.split(/[\\/]/).pop() || fallback;
}
