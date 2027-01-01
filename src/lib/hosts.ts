import { useQuery } from '@tanstack/react-query';

import { sharedWords, type HostWords } from '@/lib/host-words';
import { instancesQuery } from '@/lib/queries';

export type HostKind = 'gitlab' | 'github' | 'azure';

/** See `HostInfo.uploads`. */
type UploadSupport = 'native' | 'repo' | 'none';

/** The ways a merge can join the branch. `rebase` fast-forwards, `rebaseMerge` makes a merge commit. */
export type MergeStrategy = 'merge' | 'squash' | 'rebase' | 'rebaseMerge';

/**
 * What one kind of host is and can do. Every place that used to ask whether a host is GitHub asks
 * this table instead, so a new kind of host is one entry here and not a hunt through the screens.
 * The Rust side has the same table in `providers/host.rs`.
 */
export type HostInfo = {
  kind: HostKind;
  label: string;
  /** Two letters for a small pill. */
  short: string;
  /** The colour of the dot next to the pill. */
  dot: string;
  /** What the host calls a request for review, and its short form. */
  request: string;
  requestShort: string;
  /** What the host calls a run of its automated checks. */
  pipeline: string;
  /** Written before the number of a request: `!12` on GitLab and Azure, `#12` on GitHub. */
  mark: '!' | '#';
  /** Comments can wait in a pending review and go out together. */
  draftNotes: boolean;
  /** People can be asked for a review, and taken off again. */
  reviewers: boolean;
  /** A request can have assignees. Azure DevOps has none. */
  assignees: boolean;
  /** A request can carry labels. */
  labels: boolean;
  /** A request can have a milestone. */
  milestones: boolean;
  /** A reviewer can be marked as required, as Azure DevOps allows. */
  requiredReviewers: boolean;
  /** Jobs can be opened for their log, retried and explained. */
  jobControls: boolean;
  /** A review can also approve with suggestions or reject, as Azure DevOps votes allow. */
  extraVotes: boolean;
  /** The reactions the host offers on a comment: any emoji, eight emoji, or one like. */
  reactions: 'gitlab' | 'github' | 'like' | 'none';
  /** A comment can hold a suggestion block that the author applies with one click. */
  suggestions: boolean;
  /** The ways a merge can join the branch, in the order the merge box lists them. */
  mergeStrategies: MergeStrategy[];
  /** The repository list is saved and can be grouped by owner. */
  repoOwners: boolean;
  /** Issues or work items can be read. */
  issues: boolean;
  /**
   * Written before an issue number in text, when it can be told from a request: `#12` for an Azure
   * work item. `null` where `#12` already names a request, as on GitHub, or issues are not read.
   */
  issueMark: '#' | null;
  /** A comment can sit on a whole file, not only on a line. */
  fileComments: boolean;
  /**
   * A new comment can cover several lines, and a suggestion in it replaces all of them. GitLab
   * writes the lines into the suggestion block instead.
   */
  commentRanges: boolean;
  /**
   * How the host takes a file for a comment or a description. `native` has an API for it. `repo`
   * has none, so Kensa commits the file to the repository when the user allows it. `none` takes no
   * files. The Rust side has the same answer in `HostKind::uploads`.
   */
  uploads: UploadSupport;
  /** The largest upload Kensa lets through, in MB. `null` leaves the limit to the host. */
  uploadLimitMb: number | null;
  /** What a new request can set when it is created. The Rust side has the same flags in `host.rs`. */
  create: {
    labels: boolean;
    assignee: boolean;
    /** Squash and delete the source branch. GitHub takes these when the request is merged. */
    mergeOptions: boolean;
    /** Work items are linked by the host on creation. Others get a `Closes #n` line instead. */
    workItems: boolean;
  };
};

export const HOSTS: Record<HostKind, HostInfo> = {
  gitlab: {
    kind: 'gitlab',
    label: 'GitLab',
    short: 'GL',
    dot: 'bg-[#FC6D26]',
    request: 'merge request',
    requestShort: 'MR',
    pipeline: 'pipeline',
    mark: '!',
    draftNotes: true,
    reviewers: true,
    assignees: true,
    labels: true,
    milestones: true,
    requiredReviewers: false,
    jobControls: true,
    extraVotes: false,
    reactions: 'gitlab',
    suggestions: true,
    mergeStrategies: ['merge', 'squash'],
    repoOwners: false,
    issues: false,
    issueMark: null,
    fileComments: true,
    commentRanges: false,
    uploads: 'native',
    uploadLimitMb: null,
    create: { labels: true, assignee: true, mergeOptions: true, workItems: false }
  },
  github: {
    kind: 'github',
    label: 'GitHub',
    short: 'GH',
    dot: 'bg-foreground',
    request: 'pull request',
    requestShort: 'PR',
    pipeline: 'workflow',
    mark: '#',
    draftNotes: false,
    reviewers: true,
    assignees: true,
    labels: true,
    milestones: false,
    requiredReviewers: false,
    jobControls: false,
    extraVotes: false,
    reactions: 'github',
    suggestions: true,
    mergeStrategies: ['merge', 'squash'],
    repoOwners: true,
    issues: false,
    issueMark: null,
    fileComments: true,
    commentRanges: true,
    uploads: 'repo',
    uploadLimitMb: 25,
    create: { labels: true, assignee: true, mergeOptions: false, workItems: false }
  },
  azure: {
    kind: 'azure',
    label: 'Azure DevOps',
    short: 'AZ',
    dot: 'bg-[#0078D4]',
    request: 'pull request',
    requestShort: 'PR',
    pipeline: 'pipeline',
    mark: '!',
    draftNotes: false,
    reviewers: true,
    assignees: false,
    labels: true,
    milestones: false,
    requiredReviewers: true,
    jobControls: false,
    extraVotes: true,
    reactions: 'like',
    suggestions: false,
    mergeStrategies: ['merge', 'squash', 'rebase', 'rebaseMerge'],
    repoOwners: false,
    issues: true,
    issueMark: '#',
    fileComments: true,
    commentRanges: true,
    uploads: 'native',
    // The limit of work item attachments. Pull request attachments state none, so this is a guard.
    uploadLimitMb: 130,
    create: { labels: false, assignee: false, mergeOptions: true, workItems: true }
  }
};

/** Whether files can be attached on this host at all: with its own API, or in the repository. */
export function canUpload(host: HostInfo): boolean {
  return host.uploads !== 'none';
}

type Hosted = { kind: string };

export function hostOf(instance: Hosted | undefined | null): HostInfo {
  const kind = instance?.kind;
  return kind === 'github' || kind === 'azure' ? HOSTS[kind] : HOSTS.gitlab;
}

/** The host as a person names it: the address of a GitLab, `GitHub`, or `Azure DevOps · org`. */
export function hostTitle(instance: (Hosted & { baseUrl: string }) | undefined | null): string {
  if (!instance) return HOSTS.gitlab.label;
  if (instance.kind === 'github') return HOSTS.github.label;
  if (instance.kind === 'azure') {
    return `${HOSTS.azure.label} · ${instance.baseUrl.replace(/^https?:\/\/dev\.azure\.com\//, '')}`;
  }
  return instance.baseUrl.replace(/^https?:\/\//, '');
}

/** The host of a connected account, from its id. */
export function useHost(instanceId: number): HostInfo {
  const { data: instances = [] } = useQuery(instancesQuery);
  return hostOf(instances.find((instance) => instance.id === instanceId));
}

/** What the connected accounts are called together: their own words if all are one kind, else neutral ones. */
export function useSharedWords(): HostWords {
  const { data: instances = [] } = useQuery(instancesQuery);
  return sharedWords(
    instances.map((instance) => hostOf(instance).kind),
    HOSTS
  );
}
