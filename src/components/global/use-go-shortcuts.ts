import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';

import { toast } from '@/components/global/toaster';
import { useKeySequences } from '@/hooks/use-key-sequences';
import { repoWebUrlQuery } from '@/hooks/use-remote-link';
import type { IssueDetail, MergeRequestDetail } from '@/lib/bindings.gen';
import type { HostInfo } from '@/lib/hosts';
import { describeError } from '@/lib/ipc';
import { useIssueFixtures } from '@/lib/issues-queries/core';
import { requestIssuesQuery } from '@/lib/issues-queries/requests';
import { mergeRequestPipelineQuery } from '@/lib/queries';
import { requestLinks } from '@/lib/request-links';

import { COPY } from '@/constants';

type Page =
  | '/inbox'
  | '/reviewing'
  | '/mine'
  | '/mentions'
  | '/flagged'
  | '/issues'
  | '/todos'
  | '/settings';
type RequestTab = '' | '/guide' | '/changes' | '/commits' | '/pipeline' | '/conflicts';
type RepoTab = 'changes' | 'history' | 'branches' | 'preview';

type Props = {
  params: { instance?: string; project?: string; iid?: string; repo?: string };
  /** The open request and its host. */
  request: MergeRequestDetail | undefined;
  host: HostInfo;
  /** The open issue. */
  issue: IssueDetail | undefined;
  /** A connected account has issues. */
  hasIssues: boolean;
};

/** The O shortcuts open what is on screen somewhere else, and the G shortcuts go to a page. */
export function useGoShortcuts({ params, request, host, issue, hasIssues }: Props) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fixtures = useIssueFixtures();
  const copy = COPY.commandMenu.go;
  const { instance, project, iid, repo } = params;

  const go = (to: Page) => () => void navigate({ to });
  const inRequest = (tab: RequestTab) =>
    instance && project && iid
      ? () =>
          void navigate({
            to: `/mr/$instance/$project/$iid${tab}`,
            params: { instance, project, iid }
          })
      : undefined;
  const inRepo = (tab: RepoTab) =>
    repo ? () => void navigate({ to: `/local/$repo/${tab}`, params: { repo } }) : undefined;
  /** Some addresses have to be read first. Say so when there is none. */
  const orToast = (read: () => Promise<boolean>, missing: string) => () =>
    void read().then(
      (found) => found || toast(missing),
      (error: unknown) => toast(describeError(error), { tone: 'error' })
    );
  const openRequest = (instanceId: number, projectId: number, number: number) =>
    void navigate({
      to: '/mr/$instance/$project/$iid',
      params: {
        instance: String(instanceId),
        project: String(projectId),
        iid: String(number)
      }
    });

  const row = request?.row;
  const links = row && requestLinks(host.kind, row.webUrl, row.sourceBranch);
  const webUrl = row?.webUrl ?? issue?.issue.webUrl;

  const openRepo = orToast(async () => {
    const url = await queryClient.fetchQuery(repoWebUrlQuery(Number(repo)));
    if (url) await openUrl(url);
    return Boolean(url);
  }, copy.noRemote);
  const openPipeline =
    row &&
    orToast(async () => {
      const pipeline = await queryClient.fetchQuery(
        mergeRequestPipelineQuery(row.instanceId, row.projectId, row.iid)
      );
      if (pipeline) await openUrl(pipeline.webUrl);
      return Boolean(pipeline);
    }, copy.noPipeline);
  const openLinkedIssue =
    row && (host.issues || fixtures)
      ? orToast(async () => {
          const [first] = await queryClient.fetchQuery(
            requestIssuesQuery(fixtures, row.instanceId, row.projectId, row.iid)
          );
          if (first) {
            await navigate({
              to: '/issues/$instance/$id',
              params: { instance: String(first.instanceId), id: String(first.id) }
            });
          }
          return Boolean(first);
        }, copy.noIssue)
      : undefined;
  const openLinkedRequest =
    issue &&
    (() => {
      const [first] = issue.requests;
      if (!first) toast(copy.noRequest);
      else if (first.instanceId === 0) void openUrl(first.webUrl);
      else openRequest(first.instanceId, first.projectId, first.iid);
    });

  useKeySequences({
    openHost: webUrl ? () => void openUrl(webUrl) : repo ? openRepo : undefined,
    openFiles: links && (() => void openUrl(links.files)),
    openBranch: links && (() => void openUrl(links.branch)),
    openPipeline,
    openLinked: openLinkedIssue ?? openLinkedRequest,
    goInbox: go('/inbox'),
    goReviewing: go('/reviewing'),
    goMine: go('/mine'),
    goMentions: go('/mentions'),
    goFlagged: go('/flagged'),
    goIssues: hasIssues ? go('/issues') : undefined,
    goTodos: go('/todos'),
    goSettings: go('/settings'),
    goOverview: inRequest(''),
    goGuide: inRequest('/guide'),
    goChanges: inRequest('/changes') ?? inRepo('changes'),
    goCommits: inRequest('/commits'),
    goPipeline: inRequest('/pipeline'),
    goConflicts: row?.hasConflicts ? inRequest('/conflicts') : undefined,
    goHistory: inRepo('history'),
    goBranches: inRepo('branches'),
    goPreview: inRepo('preview')
  });
}
