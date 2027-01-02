import type { HostKind } from '@/lib/hosts';

const inPath = (branch: string) => branch.split('/').map(encodeURIComponent).join('/');

/** The pages of a request's changed files and of its source branch on the host. */
export function requestLinks(kind: HostKind, webUrl: string, branch: string) {
  switch (kind) {
    case 'github':
      return {
        files: `${webUrl}/files`,
        branch: `${webUrl.replace(/\/pull\/\d+.*$/, '')}/tree/${inPath(branch)}`
      };
    case 'gitlab':
      return {
        files: `${webUrl}/diffs`,
        branch: `${webUrl.replace(/(\/-)?\/merge_requests\/\d+.*$/, '')}/-/tree/${inPath(branch)}`
      };
    case 'azure':
      return {
        files: `${webUrl}?_a=files`,
        branch: `${webUrl.replace(/\/pullrequest\/\d+.*$/i, '')}?version=GB${encodeURIComponent(branch)}`
      };
  }
}
