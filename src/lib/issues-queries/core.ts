import { useQuery } from '@tanstack/react-query';

import { useSetting } from '@/hooks/use-setting';
import type { Instance, IssueFilter, IssuePatch, NewIssue } from '@/lib/bindings.gen';
import { hostOf } from '@/lib/hosts';
import { commands, describeError } from '@/lib/ipc';
import { FIXTURE_INSTANCE_ID } from '@/lib/issues-fixtures/data';
import {
  fixtureDelete,
  fixtureDestroy,
  fixtureListDeleted,
  fixtureRestore
} from '@/lib/issues-fixtures/deletion';
import {
  fixtureChangeKinds,
  fixtureComment,
  fixtureCreate,
  fixtureDeleteComment,
  fixtureEditComment,
  fixtureGet,
  fixtureList,
  fixtureOptions,
  fixtureRefreshDetail,
  fixtureRefreshList,
  fixtureSavedQueries,
  fixtureUpdate,
  fixtureUpload
} from '@/lib/issues-fixtures/issues';
import {
  fixtureLoadRequests,
  fixtureRequestIssues,
  fixtureSuggestions
} from '@/lib/issues-fixtures/requests';
import { instancesQuery } from '@/lib/queries';
import { sourceName, uploadAttachment, type UploadSource, type UploadTarget } from '@/lib/uploads';

/** After a background refresh was tried, the same list is not tried again for this long. */
export const RETRY_GAP_MS = 30_000;

export const OPTIONS_STALE_MS = 10 * 60_000;

export const LINK_STALE_MS = 60_000;

/** Sample issues only exist in development builds, and only while the setting is on. */
export function useIssueFixtures() {
  const [on] = useSetting('issuesFixtures');
  return import.meta.env.DEV && on;
}

const FIXTURE_INSTANCE: Instance = {
  id: FIXTURE_INSTANCE_ID,
  kind: 'azure',
  baseUrl: 'https://dev.azure.com/example',
  version: '',
  username: 'sam.rivera@example.com',
  name: 'Sam Rivera',
  avatarUrl: null,
  caPath: null,
  pollFocusedSecs: 0,
  pollBackgroundSecs: 0
};

/** The connected accounts whose host has issues. Sample mode shows one made-up account instead. */
export function useIssueInstances() {
  const fixtures = useIssueFixtures();
  const { data: instances = [], isSuccess } = useQuery(instancesQuery);
  const real = instances.filter((instance) => hostOf(instance).issues);
  return { instances: fixtures ? [FIXTURE_INSTANCE] : real, loaded: isSuccess || fixtures };
}

/**
 * The one place that decides between the host and the sample data, so no screen calls `commands`
 * for issues. Every function has the shape of the command it stands in for.
 */
export function api(fixtures: boolean) {
  if (fixtures) {
    return {
      list: (_instanceId: number, filter: IssueFilter) => fixtureList(filter),
      refresh: (_instanceId: number, filter: IssueFilter) => fixtureRefreshList(filter),
      get: (_instanceId: number, id: number) => fixtureGet(id),
      refreshDetail: (_instanceId: number, id: number) => fixtureRefreshDetail(id),
      update: (_instanceId: number, id: number, patch: IssuePatch) => fixtureUpdate(id, patch),
      comment: (_instanceId: number, id: number, body: string) => fixtureComment(id, body),
      editComment: (_instanceId: number, id: number, commentId: string, body: string) =>
        fixtureEditComment(id, commentId, body),
      deleteComment: (_instanceId: number, id: number, commentId: string) =>
        fixtureDeleteComment(id, commentId),
      upload: (_target: UploadTarget, source: UploadSource) => fixtureUpload(sourceName(source)),
      create: (_instanceId: number, issue: NewIssue) => fixtureCreate(issue),
      options: () => fixtureOptions(),
      savedQueries: () => fixtureSavedQueries(),
      changeKinds: (_instanceId: number, ids: number[], kind: string) =>
        fixtureChangeKinds(ids, kind),
      remove: (_instanceId: number, _project: string, id: number, destroy: boolean) =>
        fixtureDelete(id, destroy),
      restore: (_instanceId: number, _project: string, id: number) => fixtureRestore(id),
      destroy: (_instanceId: number, _project: string, id: number) => fixtureDestroy(id),
      listDeleted: () => fixtureListDeleted(),
      loadRequests: (_instanceId: number, ids: number[]) => fixtureLoadRequests(ids),
      requestIssues: (_instanceId: number, projectId: number, iid: number) =>
        fixtureRequestIssues(projectId, iid),
      suggestions: (_instanceId: number, projectId: number, iid: number) =>
        fixtureSuggestions(projectId, iid)
    };
  }
  return {
    list: commands.listIssues,
    refresh: commands.refreshIssues,
    get: commands.getIssue,
    refreshDetail: commands.refreshIssue,
    update: commands.updateIssue,
    comment: commands.addIssueComment,
    editComment: commands.editIssueComment,
    deleteComment: commands.deleteIssueComment,
    upload: uploadAttachment,
    create: commands.createIssue,
    options: commands.listIssueOptions,
    savedQueries: commands.listSavedQueries,
    changeKinds: commands.changeIssueKinds,
    remove: (instanceId: number, project: string, id: number, destroy: boolean) =>
      commands.deleteIssue(instanceId, project, id, destroy),
    restore: commands.restoreIssue,
    destroy: commands.destroyDeletedIssue,
    listDeleted: (instanceId: number) => commands.listDeletedIssues(instanceId, null),
    loadRequests: commands.loadIssueRequests,
    requestIssues: commands.listRequestIssues,
    suggestions: commands.suggestRequestIssues
  };
}

/** The text of a failed command. A host that cannot do issues yet has its own message. */
const UNSUPPORTED = /cannot do that yet/i;

export function isUnsupported(error: unknown) {
  return UNSUPPORTED.test(describeError(error));
}
