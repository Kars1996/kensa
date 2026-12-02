/** What "work on this" starts from. It carries what the flow needs, so no screen is read twice. */
export type WorkTarget =
  | {
      kind: 'request';
      instanceId: number;
      projectId: number;
      iid: number;
      projectPath: string;
      sourceBranch: string;
      title: string;
    }
  | {
      kind: 'issue';
      instanceId: number;
      id: number;
      /** How people say it: `#1234`. */
      key: string;
      title: string;
      /** The kind in the host's words: Bug, Task, User Story. */
      issueKind: string;
      /** The Azure project the issue is in. The clone is looked for by its repository. */
      project: string;
    };

type HostKind = 'gitlab' | 'github' | 'azure';

/** The address to clone a project from, for a host kind and its base address. */
export function cloneUrlFor(kind: string, baseUrl: string, projectPath: string): string {
  if (kind === 'github') return `https://github.com/${projectPath}.git`;
  if (kind === 'azure') {
    // An Azure repository is written project/repository.
    const [project = '', ...rest] = projectPath.split('/');
    return `${baseUrl}/${encodeURIComponent(project)}/_git/${encodeURIComponent(rest.join('/') || project)}`;
  }
  return `${baseUrl}/${projectPath}.git`;
}

/** The host of a connected instance, as the core compares it with a remote. */
export function hostOfBase(baseUrl: string): string {
  try {
    return new URL(baseUrl).host;
  } catch {
    return '';
  }
}

export type StateLike = { name: string; category: string };

/**
 * The state that means "being worked on": the first one in the started category, preferring a name
 * that says so. `null` when the project has none.
 */
export function startedState(states: StateLike[]): string | null {
  const started = states.filter((state) => state.category === 'started');
  if (started.length === 0) return null;
  const named = started.find((state) => /active|progress|doing|started/i.test(state.name));
  return (named ?? started[0]).name;
}

/** A person for the chip of a linked request: the request mark and a short title. */
export function chipText(mark: string, title: string, max = 28): string {
  const short = title.length > max ? `${title.slice(0, max - 1).trimEnd()}…` : title;
  return `${mark} ${short}`.trim();
}

/** The settings the core needs, from the saved ones. */
export function workOptionsFrom(
  settings: { checkoutMethod: string; worktreeFolder: string; workDirty: string },
  stashMessage: string,
  dirty?: 'stash' | 'worktree' | 'switch'
) {
  return {
    method: settings.checkoutMethod === 'worktree' ? 'worktree' : 'switch',
    worktreeFolder: settings.worktreeFolder.trim(),
    dirty: dirty ?? settings.workDirty,
    stashMessage
  };
}

export type { HostKind };
