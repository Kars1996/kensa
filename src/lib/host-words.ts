import type { HostInfo } from '@/lib/hosts';

function matchCase(word: string, like: string): string {
  return like[0] === like[0].toUpperCase() ? word[0].toUpperCase() + word.slice(1) : word;
}

/**
 * Puts the words of a host into a sentence written for GitLab: `merge request`, `GitLab` and
 * `pipeline` become what this host calls them. Use it for text shown while one host is known.
 */
export function hostWords(text: string, host: HostWords): string {
  return text
    .replaceAll(/merge request/gi, (found) => matchCase(host.request, found))
    .replaceAll(/pipeline/gi, (found) => matchCase(host.pipeline, found))
    .replaceAll('GitLab', host.label);
}

export type HostWords = Pick<HostInfo, 'label' | 'request' | 'pipeline'>;

const MIXED_WORDS: HostWords = {
  label: 'your host',
  request: 'pull or merge request',
  pipeline: 'pipeline'
};

/** The words every connected host agrees on, or neutral ones when the hosts differ or none is connected. */
export function sharedWords(kinds: string[], hosts: Record<string, HostWords>): HostWords {
  const first = hosts[kinds[0]];
  return first && kinds.every((kind) => kind === kinds[0]) ? first : MIXED_WORDS;
}
