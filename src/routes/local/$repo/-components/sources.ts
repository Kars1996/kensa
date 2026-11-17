/** Where a changed file sits. Untracked files show in the unstaged group. */
export type FileSource = 'staged' | 'unstaged' | 'untracked';

export const FILE_SOURCES: FileSource[] = ['staged', 'unstaged', 'untracked'];

export const groupOf = (source: FileSource) => (source === 'staged' ? 'staged' : 'unstaged');
