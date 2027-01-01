import { useEffect, useState } from 'react';

import { useQuery } from '@tanstack/react-query';

import type { PickedLines } from '@/components/diff/file-section';
import { fileAnchor, usePatchFiles } from '@/components/diff/patch-stats';
import { scrollToFile } from '@/components/diff/scroll-to-file';
import { useSetting } from '@/hooks/use-setting';
import { commands } from '@/lib/ipc';
import {
  discussionsQuery,
  draftsQuery,
  instancesQuery,
  mergeRequestCommitsQuery,
  mergeRequestPatchQuery,
  mergeRequestQuery,
  mergeRequestVersionsQuery,
  rangePatchQuery
} from '@/lib/queries';

import { type Scope } from '../-components/scope-bar';
import { GROUP } from './group';
import { useReviewActions } from './use-review-actions';
import { useWideScreen } from './use-wide-screen';

export function useChangesPatch({
  instanceId,
  projectId,
  iid,
  targetFile
}: {
  instanceId: number;
  projectId: number;
  iid: number;
  targetFile: string | undefined;
}) {
  const [storedStyle, setStoredStyle] = useSetting('diffStyle');
  const [autoSplit] = useSetting('autoSplit');
  const wide = useWideScreen();
  const diffStyle = autoSplit && wide ? 'split' : storedStyle;
  const [fileView, setFileView] = useSetting('fileListView');
  const { data: detail } = useQuery(mergeRequestQuery(instanceId, projectId, iid));
  const headSha = detail?.headSha ?? '';
  const [scope, setScope] = useState<Scope>({ kind: 'all' });
  const { data: commits = [] } = useQuery(mergeRequestCommitsQuery(instanceId, projectId, iid));
  const { data: versions = [] } = useQuery(mergeRequestVersionsQuery(instanceId, projectId, iid));
  const { data: instances = [] } = useQuery(instancesQuery);
  const whole = scope.kind === 'all';
  // The whole patch waits for the head commit, so it can be cached by that commit.
  const wholePatch = useQuery({
    ...mergeRequestPatchQuery(instanceId, projectId, iid, headSha),
    enabled: Boolean(detail) && whole
  });
  const commit = scope.kind === 'commit' ? commits.find((item) => item.sha === scope.sha) : null;
  const sides =
    scope.kind === 'commit'
      ? { from: '', to: scope.sha }
      : scope.kind === 'range'
        ? { from: scope.from, to: scope.to }
        : null;
  const partPatch = useQuery({
    ...rangePatchQuery(instanceId, projectId, sides?.from ?? '', sides?.to ?? ''),
    enabled: sides !== null
  });
  const shown = whole ? wholePatch : partPatch;
  const patch = shown.data;
  const isError = shown.isError;
  const { data: discussions = [] } = useQuery(discussionsQuery(instanceId, projectId, iid));
  const { data: drafts = [] } = useQuery(draftsQuery(instanceId, projectId, iid));
  const actions = useReviewActions(instanceId, projectId, iid);
  const [composing, setComposing] = useState<(PickedLines & { path: string }) | null>(null);
  // The file whose comment box for the whole file is open.
  const [fileComposing, setFileComposing] = useState<string | null>(null);
  const files = usePatchFiles(patch);
  // The text of the lines being commented on, so the box can offer to suggest a change to them.
  const { data: composeFile } = useQuery({
    queryKey: ['mr-file', instanceId, projectId, headSha, composing?.path],
    queryFn: () =>
      commands.getMergeRequestFile(instanceId, projectId, headSha, composing?.path ?? ''),
    enabled: Boolean(composing && headSha)
  });
  const composeLine =
    composing && composing.side === 'additions' && composeFile != null
      ? composeFile
          .split(/\r?\n/)
          .slice((composing.start ?? composing.line) - 1, composing.line)
          .join('\n')
      : null;
  // A link from the pipeline page asks for one file. Wait for the files, then scroll to it.
  useEffect(() => {
    if (!targetFile || files.length === 0) return;
    const timer = setTimeout(() => scrollToFile(fileAnchor(GROUP, targetFile)), 150);
    return () => clearTimeout(timer);
  }, [targetFile, files.length]);

  return {
    setStoredStyle,
    diffStyle,
    fileView,
    setFileView,
    detail,
    scope,
    setScope,
    commits,
    versions,
    instances,
    whole,
    commit,
    sides,
    patch,
    isError,
    discussions,
    drafts,
    actions,
    composing,
    setComposing,
    fileComposing,
    setFileComposing,
    files,
    composeLine
  };
}

export type ChangesPatchState = ReturnType<typeof useChangesPatch>;
