import { useEffect, useMemo, useRef, useState } from 'react';

import { useHotkeys } from 'react-hotkeys-hook';

import { useLsp } from '@/hooks/use-lsp';
import { useSetting } from '@/hooks/use-setting';
import { mergeRequestFileLoader, mergeRequestMedia } from '@/lib/mr-file-loader';

import { COPY } from '@/constants';

import { GROUP } from './group';
import type { ChangesFilesState } from './use-changes-files';
import type { ChangesPatchState } from './use-changes-patch';

export function useChangesSources({
  instanceId,
  projectId,
  detail,
  scope,
  setScope,
  commits,
  versions,
  instances,
  whole,
  commit,
  discussions,
  files,
  openSince,
  shortcutKeys
}: {
  instanceId: number;
  projectId: number;
  detail: ChangesPatchState['detail'];
  scope: ChangesPatchState['scope'];
  setScope: ChangesPatchState['setScope'];
  commits: ChangesPatchState['commits'];
  versions: ChangesPatchState['versions'];
  instances: ChangesPatchState['instances'];
  whole: ChangesPatchState['whole'];
  commit: ChangesPatchState['commit'];
  discussions: ChangesPatchState['discussions'];
  files: ChangesPatchState['files'];
  openSince: ChangesFilesState['openSince'];
  shortcutKeys: ChangesFilesState['shortcutKeys'];
}) {
  const [panelWidth, setPanelWidth] = useSetting('filesPanelWidth');
  const [panelOpen, setPanelOpen] = useSetting('filesPanelOpen');
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  useHotkeys(shortcutKeys('filesPanel'), () => setPanelOpen(!panelOpen), { preventDefault: true });
  const startResize = (event: React.PointerEvent) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = panelWidth;
    const clamp = (value: number) => Math.min(560, Math.max(220, value));
    const move = (moved: PointerEvent) => setDragWidth(clamp(startWidth + moved.clientX - startX));
    const up = (ended: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setPanelWidth(clamp(startWidth + ended.clientX - startX));
      setDragWidth(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  // The two sides of what is on show, so unchanged lines can expand.
  const baseSha = whole
    ? (detail?.baseSha ?? '')
    : scope.kind === 'commit'
      ? (commit?.parentSha ?? '')
      : scope.kind === 'range'
        ? scope.from
        : '';
  const loadHead = whole
    ? (detail?.headSha ?? '')
    : scope.kind === 'commit'
      ? scope.sha
      : scope.kind === 'range'
        ? scope.to
        : '';
  const loader = useMemo(
    () => (loadHead ? mergeRequestFileLoader(instanceId, projectId, baseSha, loadHead) : undefined),
    [instanceId, projectId, baseSha, loadHead]
  );

  const media = useMemo(
    () => (loadHead ? mergeRequestMedia(instanceId, projectId, baseSha, loadHead) : undefined),
    [instanceId, projectId, baseSha, loadHead]
  );

  const lsp = useLsp({
    instanceId,
    projectId,
    projectPath: detail?.row.projectPath ?? '',
    gitRef: loadHead,
    group: GROUP,
    paths: files.map((file) => file.name)
  });
  const lspUsable = lsp.status?.state === 'ready' || lsp.status?.state === 'approximate';

  // When the user last commented tells which pushes and commits are new to them.
  const me = instances.find((instance) => instance.id === instanceId)?.username;
  const reviewedAt = useMemo(() => {
    const times = discussions.flatMap((discussion) =>
      discussion.notes
        .filter((note) => !note.system && note.author.username === me)
        .map((note) => Date.parse(note.createdAt))
    );
    return times.length > 0 ? Math.max(...times) : null;
  }, [discussions, me]);
  const seen =
    reviewedAt === null
      ? undefined
      : versions.find((version) => Date.parse(version.createdAt) <= reviewedAt);
  const sinceReview = seen && versions[0] && seen.id !== versions[0].id ? seen : null;
  // Open on what changed since the last review, once, when the user asked for that.
  const appliedSince = useRef(false);
  useEffect(() => {
    if (!openSince || appliedSince.current || !sinceReview || !versions[0]) return;
    appliedSince.current = true;
    setScope({
      kind: 'range',
      from: sinceReview.headSha,
      to: versions[0].headSha,
      label: COPY.mr.scope.sinceReview
    });
  }, [openSince, sinceReview, versions, setScope]);
  const newCommits = useMemo(
    () =>
      new Set(
        reviewedAt === null || !sinceReview
          ? []
          : commits
              .filter((item) => Date.parse(item.committedAt) > reviewedAt)
              .map((item) => item.sha)
      ),
    [commits, reviewedAt, sinceReview]
  );

  return {
    panelWidth,
    panelOpen,
    setPanelOpen,
    dragWidth,
    startResize,
    loadHead,
    loader,
    media,
    lsp,
    lspUsable,
    reviewedAt,
    sinceReview,
    newCommits
  };
}

export type ChangesSourcesState = ReturnType<typeof useChangesSources>;
