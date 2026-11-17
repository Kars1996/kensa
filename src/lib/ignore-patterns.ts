import { COPY } from '@/constants';

export type IgnoreTarget = { path: string; tracked: boolean };

export type IgnoreOption = {
  id: string;
  label: string;
  /** Lines to add to `.gitignore`. */
  patterns: string[];
  /** Tracked files the patterns cover. They leave the index so the ignore takes effect. */
  untrack: string[];
};

const copy = COPY.localRepo.ignore;

function extensionOf(path: string) {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  // A leading dot (`.env`) is a name, not an extension.
  return dot > 0 ? name.slice(dot + 1) : '';
}

function folderOf(path: string) {
  const index = path.lastIndexOf('/');
  return index === -1 ? '' : path.slice(0, index);
}

/** Every parent folder, nearest first: `a/b/c.ts` gives `a/b` then `a`. */
function ancestors(path: string) {
  const folders: string[] = [];
  let folder = folderOf(path);
  while (folder) {
    folders.push(folder);
    folder = folderOf(folder);
  }
  return folders;
}

function covered(targets: IgnoreTarget[], matches: (path: string) => boolean) {
  return targets.filter((target) => target.tracked && matches(target.path)).map((t) => t.path);
}

/**
 * The ways to ignore a set of files. One file gives its file, each parent folder, and its
 * extension. Many files give the files, their folders, and their extensions.
 */
export function ignoreOptions(targets: IgnoreTarget[]): IgnoreOption[] {
  if (targets.length === 0) return [];
  const options: IgnoreOption[] = [];

  if (targets.length === 1) {
    const { path } = targets[0];
    options.push({
      id: 'file',
      label: copy.thisFile(path.slice(path.lastIndexOf('/') + 1)),
      patterns: [`/${path}`],
      untrack: covered(targets, (candidate) => candidate === path)
    });
    for (const folder of ancestors(path)) {
      options.push({
        id: `folder:${folder}`,
        label: copy.folder(`${folder}/`),
        patterns: [`/${folder}/`],
        untrack: covered(targets, (candidate) => candidate.startsWith(`${folder}/`))
      });
    }
    const extension = extensionOf(path);
    if (extension) {
      options.push({
        id: 'extension',
        label: copy.extension(`.${extension}`),
        patterns: [`*.${extension}`],
        untrack: covered(targets, (candidate) => candidate.endsWith(`.${extension}`))
      });
      const folder = folderOf(path);
      if (folder) {
        options.push({
          id: 'extension-in-folder',
          label: copy.extensionInFolder(`.${extension}`, `${folder}/`),
          patterns: [`/${folder}/*.${extension}`],
          untrack: covered(
            targets,
            (candidate) => candidate.startsWith(`${folder}/`) && candidate.endsWith(`.${extension}`)
          )
        });
      }
    }
    return options;
  }

  options.push({
    id: 'files',
    label: copy.theseFiles(targets.length),
    patterns: targets.map((target) => `/${target.path}`),
    untrack: covered(targets, () => true)
  });
  const folders = [...new Set(targets.map((target) => folderOf(target.path)).filter(Boolean))];
  if (folders.length > 0) {
    options.push({
      id: 'folders',
      label: copy.theirFolders(folders.length),
      patterns: folders.map((folder) => `/${folder}/`),
      untrack: covered(targets, (candidate) =>
        folders.some((folder) => candidate.startsWith(`${folder}/`))
      )
    });
  }
  const extensions = [
    ...new Set(targets.map((target) => extensionOf(target.path)).filter(Boolean))
  ];
  if (extensions.length > 0) {
    options.push({
      id: 'extensions',
      label: copy.theirExtensions(extensions.map((extension) => `.${extension}`).join(', ')),
      patterns: extensions.map((extension) => `*.${extension}`),
      untrack: covered(targets, (candidate) =>
        extensions.some((extension) => candidate.endsWith(`.${extension}`))
      )
    });
  }
  return options;
}
