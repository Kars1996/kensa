import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { FileDiffMetadata } from '@pierre/diffs';
import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { useHotkeys } from 'react-hotkeys-hook';
import { FaCheck, FaChevronLeft, FaList, FaRegComment, FaSitemap } from 'react-icons/fa';

import { FileTreeView } from '@/components/diff/file-tree-view';
import { PatchView } from '@/components/diff/lazy-patch-view';
import { LspChip } from '@/components/diff/lsp-chip';
import {
  fileAnchor,
  fileSignature,
  fileStats,
  patchTotals,
  splitPath,
  usePatchFiles,
  filterPatch,
  ignoreWhitespaceChanges
} from '@/components/diff/patch-stats';
import type { LineNote } from '@/components/diff/file-section';
import { scrollToFile } from '@/components/diff/scroll-to-file';
import { Checkbox } from '@/components/global/checkbox';
import { FlagBadge } from '@/components/global/flag-badge';
import { FlagBanner } from '@/components/global/flag-banner';
import { RowMenu } from '@/components/global/row-menu';
import { Segmented } from '@/components/global/segmented';
import { useLsp } from '@/hooks/use-lsp';
import { useReviewActions } from '@/hooks/use-review-actions';
import { useSetting } from '@/hooks/use-setting';
import { useWideScreen } from '@/hooks/use-wide-screen';
import { mrKeyOf } from '@/lib/keys';
import { categoryOf, evaluateFlags, statKind, summarizePatch } from '@/lib/flags';
import { hostOf } from '@/lib/hosts';
import { commands } from '@/lib/ipc';
import { mergeRequestFileLoader, mergeRequestMedia } from '@/lib/mr-file-loader';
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
import { useShortcuts } from '@/lib/shortcuts';
import { isInStatView, useStatView } from '@/lib/stat-view';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';
import type { FlagSeverity } from '@/constants/flags';

import { type Context, DraftView, Thread } from './-components/activity';
import { CommentComposer } from './-components/comment-composer';
import { FileFilterMenu, type FileFilter } from './-components/file-filter';
import { FileNotes } from './-components/file-notes';
import { ScopeBar, type Scope } from './-components/scope-bar';
import { SubmitReview } from './-components/submit-review';

export const Route = createFileRoute('/mr/$instance/$project/$iid/changes')({
  validateSearch: (search: Record<string, unknown>): { file?: string } => ({
    file: typeof search.file === 'string' ? search.file : undefined
  }),
  component: ChangesPage
});

const GROUP = 'mr';

function ChangesPage() {
  const params = Route.useParams();
  const instanceId = Number(params.instance);
  const projectId = Number(params.project);
  const iid = Number(params.iid);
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
  const [composing, setComposing] = useState<{
    path: string;
    side: 'additions' | 'deletions';
    line: number;
  } | null>(null);
  // The file whose comment box for the whole file is open.
  const [fileComposing, setFileComposing] = useState<string | null>(null);
  const files = usePatchFiles(patch);
  // The text of the line being commented on, so the box can offer to suggest a change to it.
  const { data: composeFile } = useQuery({
    queryKey: ['mr-file', instanceId, projectId, headSha, composing?.path],
    queryFn: () =>
      commands.getMergeRequestFile(instanceId, projectId, headSha, composing?.path ?? ''),
    enabled: Boolean(composing && headSha)
  });
  const composeLine =
    composing && composing.side === 'additions' && composeFile != null
      ? (composeFile.split(/\r?\n/)[composing.line - 1] ?? null)
      : null;
  // A link from the pipeline page asks for one file. Wait for the files, then scroll to it.
  const { file: targetFile } = Route.useSearch();
  useEffect(() => {
    if (!targetFile || files.length === 0) return;
    const timer = setTimeout(() => scrollToFile(fileAnchor(GROUP, targetFile)), 150);
    return () => clearTimeout(timer);
  }, [targetFile, files.length]);
  // A file marked as viewed is remembered with a signature of its changes.
  const [viewedAll, setViewedAll] = useSetting('viewedFiles');
  const mrKey = mrKeyOf({ instanceId, projectId, iid });
  const viewed = viewedAll[mrKey] ?? {};
  // A file's signature changes only when its own hunks do, so a push that leaves a file alone
  // keeps it viewed.
  const signatures = new Map(files.map((file) => [file.name, fileSignature(file)]));
  const [viewedPolicy] = useSetting('viewedPolicy');
  const isViewed = (path: string) =>
    signatures.has(path) &&
    (viewedPolicy === 'keep' ? path in viewed : viewed[path] === signatures.get(path));
  const markViewed = (paths: string[]) => {
    const next = { ...viewed };
    for (const path of paths) next[path] = signatures.get(path) ?? '';
    setViewedAll({ ...viewedAll, [mrKey]: next });
  };
  const toggleViewed = (path: string) => {
    const next = { ...viewed };
    if (isViewed(path)) delete next[path];
    else next[path] = signatures.get(path) ?? '';
    setViewedAll({ ...viewedAll, [mrKey]: next });
  };
  const viewedCount = files.filter((file) => isViewed(file.name)).length;
  const [flagRules] = useSetting('flagRules');
  const [categories] = useSetting('fileCategories');
  const [behavior] = useSetting('categoryBehavior');
  const [flaggedFirst] = useSetting('flaggedFirst');
  const [collapseLong] = useSetting('collapseLong');
  const [openSince] = useSetting('openSinceReview');
  const behaviorOf = (path: string) => behavior[categoryOf(categories, path)?.id ?? ''] ?? 'show';
  // The rules this change trips, by file, so the list can mark the files that tripped them.
  const flagsByFile = useMemo(() => {
    const map = new Map<
      string,
      Array<{ id: string; name: string; severity: FlagSeverity; detail: string }>
    >();
    if (!patch) return map;
    for (const flag of evaluateFlags(flagRules, categories, summarizePatch(patch))) {
      for (const path of flag.files) {
        const list = map.get(path) ?? [];
        list.push({
          id: flag.rule.id,
          name: flag.rule.name,
          severity: flag.rule.severity,
          detail:
            flag.rule.kind === 'paths'
              ? COPY.mr.overview.matches(flag.rule.patterns.join(', '))
              : COPY.mr.overview.overLines(flag.rule.threshold)
        });
        map.set(path, list);
      }
    }
    return map;
  }, [patch, flagRules, categories]);
  const totals = patchTotals(files);
  // Files the user hid from this review, and the quick filter above the list.
  const [hiddenAll, setHiddenAll] = useSetting('hiddenFiles');
  const hidden = useMemo(() => new Set(hiddenAll[mrKey] ?? []), [hiddenAll, mrKey]);
  const toggleHidden = (path: string) => {
    const next = new Set(hidden);
    if (!next.delete(path)) next.add(path);
    setHiddenAll({ ...hiddenAll, [mrKey]: [...next] });
  };
  const [filter, setFilter] = useState<FileFilter>('all');
  const [query, setQuery] = useState('');
  // The files that have a thread on them, for the "only files with threads" filter.
  const threadFiles = new Set(
    discussions.flatMap((discussion) => {
      const position = discussion.notes[0]?.position;
      const path = position?.newPath || position?.oldPath;
      return path ? [path] : [];
    })
  );
  const matchesFilter = (path: string) =>
    filter === 'all'
      ? behaviorOf(path) !== 'hide'
      : filter === 'flagged'
        ? flagsByFile.has(path)
        : filter === 'unviewed'
          ? !isViewed(path)
          : filter === 'threads'
            ? threadFiles.has(path)
            : categoryOf(categories, path)?.id === filter;
  // The line count in the header can also narrow the list, when the user turns that on.
  const statView = useStatView(mrKey);
  const [statFilters] = useSetting('statFiltersChanges');
  const inStat = (path: string) =>
    !statFilters || isInStatView(statView, statKind(categories, path));
  const inFilter = (path: string) =>
    matchesFilter(path) && inStat(path) && path.toLowerCase().includes(query.trim().toLowerCase());
  const countIn = (id: string) =>
    files.filter((file) => categoryOf(categories, file.name)?.id === id).length;
  const counts: Record<FileFilter, number> = {
    all: files.length,
    flagged: files.filter((file) => flagsByFile.has(file.name)).length,
    unviewed: files.filter((file) => !isViewed(file.name)).length,
    threads: files.filter((file) => threadFiles.has(file.name)).length,
    tests: countIn('tests'),
    dependencies: countIn('dependencies'),
    generated: countIn('generated'),
    binaries: countIn('binaries')
  };
  // Flagged files come first, then the rest in the order of the patch.
  const listFiles = files
    .filter((file) => !hidden.has(file.name) && inFilter(file.name))
    .sort((a, b) =>
      flaggedFirst ? Number(flagsByFile.has(b.name)) - Number(flagsByFile.has(a.name)) : 0
    );
  const autoHidden = files.filter(
    (file) => behaviorOf(file.name) === 'hide' && !hidden.has(file.name)
  ).length;
  const { keys: shortcutKeys, label: shortcutLabel } = useShortcuts();
  const reviewLines = listFiles.reduce((sum, file) => {
    const stats = fileStats(file);
    return sum + stats.added + stats.removed;
  }, 0);
  const [ignoreSpace, setIgnoreSpace] = useSetting('ignoreWhitespace');
  const [viewedOnScroll] = useSetting('markViewedOnScroll');
  const shownPatch = useMemo(() => {
    if (patch === undefined) return patch;
    const filtered =
      hidden.size === 0 &&
      filter === 'all' &&
      autoHidden === 0 &&
      query.trim() === '' &&
      !statFilters
        ? patch
        : filterPatch(patch, (path) => !hidden.has(path) && inFilter(path));
    return ignoreSpace ? ignoreWhitespaceChanges(filtered) : filtered;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patch, hidden, filter, query, flagsByFile, categories, ignoreSpace, statFilters, statView]);

  const canCommentOnFile =
    whole && hostOf(instances.find((item) => item.id === instanceId)).fileComments;
  /** Open the box for a comment on a whole file, and unfold the file when it is folded. */
  const commentOnFile = (path: string) => {
    document
      .getElementById(fileAnchor(GROUP, path))
      ?.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')
      ?.click();
    setFileComposing(path);
    scrollToFile(fileAnchor(GROUP, path));
  };

  // The latest values, for the scroll handler and the key shortcuts, which are set up once.
  const live = useRef({
    listFiles,
    isViewed,
    markViewed,
    toggleViewed,
    canCommentOnFile,
    commentOnFile
  });
  useEffect(() => {
    live.current = {
      listFiles,
      isViewed,
      markViewed,
      toggleViewed,
      canCommentOnFile,
      commentOnFile
    };
  });
  /** The index of the file at the top of the diff. */
  const fileInView = () => {
    const container = document.getElementById('diff-scroll');
    if (!container) return 0;
    const top = container.getBoundingClientRect().top + 40;
    const names = live.current.listFiles;
    const index = names.findIndex((file) => {
      const element = document.getElementById(fileAnchor(GROUP, file.name));
      return element !== null && element.getBoundingClientRect().bottom > top;
    });
    return index === -1 ? 0 : index;
  };
  const step = (by: number) => {
    const names = live.current.listFiles;
    const target = names[Math.min(names.length - 1, Math.max(0, fileInView() + by))];
    if (target) scrollToFile(fileAnchor(GROUP, target.name));
  };
  useHotkeys(shortcutKeys('nextFile'), () => step(1));
  useHotkeys(shortcutKeys('prevFile'), () => step(-1));
  useHotkeys(shortcutKeys('toggleViewed'), () => {
    const file = live.current.listFiles[fileInView()];
    if (file && whole) live.current.toggleViewed(file.name);
  });
  useHotkeys(shortcutKeys('toggleWhitespace'), () => setIgnoreSpace(!ignoreSpace));
  useHotkeys(
    shortcutKeys('commentOnFile'),
    () => {
      const file = live.current.listFiles[fileInView()];
      if (file && live.current.canCommentOnFile) live.current.commentOnFile(file.name);
    },
    { preventDefault: true }
  );

  // Scrolling past a file marks it as viewed. A jump of many screens at once, such as clicking a
  // file in the list, is not reading, so it marks nothing.
  useEffect(() => {
    if (!viewedOnScroll || !whole) return;
    const container = document.getElementById('diff-scroll');
    if (!container) return;
    let last = container.scrollTop;
    let frame = 0;
    const check = () => {
      frame = 0;
      const moved = Math.abs(container.scrollTop - last);
      last = container.scrollTop;
      if (moved > container.clientHeight * 1.5) return;
      const top = container.getBoundingClientRect().top;
      const passed = live.current.listFiles
        .filter((file) => !live.current.isViewed(file.name))
        .filter((file) => {
          const element = document.getElementById(fileAnchor(GROUP, file.name));
          return element !== null && element.getBoundingClientRect().bottom < top + 4;
        })
        .map((file) => file.name);
      if (passed.length > 0) live.current.markViewed(passed);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [viewedOnScroll, whole]);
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
  }, [openSince, sinceReview, versions]);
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

  const context: Context = {
    instanceId,
    projectId,
    projectPath: detail?.row.projectPath ?? '',
    iid
  };

  /** Threads, pending comments and the comment box that belong under lines of one file. */
  const notesFor = (file: FileDiffMetadata): LineNote[] => {
    if (!detail || !whole) return [];
    const matches = (position: { newPath?: string; oldPath?: string }) =>
      (position.newPath || position.oldPath) === file.name;
    const sideOf = (position: {
      newLine?: number | null;
      oldLine?: number | null;
      startLine?: number | null;
    }) => {
      const start = position.startLine ?? undefined;
      return position.newLine != null
        ? ({ side: 'additions', line: position.newLine, start } as const)
        : position.oldLine != null
          ? ({ side: 'deletions', line: position.oldLine, start } as const)
          : null;
    };
    const buckets = new Map<string, LineNote & { items: ReactNode[] }>();
    const add = (
      side: 'additions' | 'deletions',
      line: number,
      item: ReactNode,
      range?: { start?: number }
    ) => {
      const key = `${side}:${line}`;
      const bucket = buckets.get(key) ?? { side, lineNumber: line, content: null, items: [] };
      // Threads mark their lines. The comment box and pending comments do not.
      if (range) {
        bucket.markLines = true;
        if (range.start !== undefined) {
          bucket.rangeStart = Math.min(bucket.rangeStart ?? range.start, range.start);
        }
      }
      bucket.items.push(item);
      buckets.set(key, bucket);
    };
    for (const discussion of discussions) {
      const position = discussion.notes[0]?.position;
      const place = position && matches(position) ? sideOf(position) : null;
      if (!place) continue;
      add(
        place.side,
        place.line,
        <Thread key={discussion.id} discussion={discussion} drafts={[]} context={context} />,
        { start: place.start }
      );
    }
    for (const draft of drafts) {
      const place = draft.position && matches(draft.position) ? sideOf(draft.position) : null;
      if (!place || draft.replyTo) continue;
      add(
        place.side,
        place.line,
        <DraftView
          key={`draft-${draft.id}`}
          draft={draft}
          removing={actions.removeDraft.isPending}
          onRemove={() => actions.removeDraft.mutate(draft.id)}
        />
      );
    }
    if (composing && composing.path === file.name) {
      add(
        composing.side,
        composing.line,
        <CommentComposer
          key='composer'
          instanceId={instanceId}
          projectId={projectId}
          iid={iid}
          projectPath={context.projectPath}
          pending={actions.comment.isPending || actions.draft.isPending}
          lineText={composeLine}
          onCancel={() => setComposing(null)}
          onSubmit={(body, mode) => {
            const position = {
              kind: 'line' as const,
              oldPath: file.prevName ?? file.name,
              newPath: file.name,
              oldLine: composing.side === 'deletions' ? composing.line : null,
              newLine: composing.side === 'additions' ? composing.line : null,
              baseSha: detail.baseSha,
              startSha: detail.startSha,
              headSha: detail.headSha
            };
            if (mode === 'draft') actions.draft.mutate({ body, position });
            else actions.comment.mutate({ body, position });
            setComposing(null);
          }}
        />
      );
    }
    return [...buckets.values()].map(({ items, ...note }) => ({
      ...note,
      content: <div className='flex flex-col gap-2 bg-inset p-3'>{items}</div>
    }));
  };

  const bar = (
    <ScopeBar
      scope={scope}
      commits={commits}
      versions={versions}
      reviewedAt={reviewedAt}
      newCommits={newCommits}
      sinceReview={sinceReview}
      onChange={setScope}
    />
  );
  if (isError || patch === undefined || files.length === 0) {
    return (
      <div className='flex min-h-0 flex-1 flex-col'>
        {bar}
        <p
          className={
            isError ? 'p-6 text-[13px] text-negative' : 'p-6 text-[13px] text-foreground-subtle'
          }
        >
          {isError ? COPY.mr.loadFailed : patch === undefined ? COPY.mr.loading : COPY.mr.noChanges}
        </p>
      </div>
    );
  }

  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      {bar}
      <div className='flex min-h-0 flex-1'>
        {!panelOpen && (
          <div className='flex w-11 shrink-0 flex-col items-center gap-2 pt-2.5 shadow-[inset_-1px_0_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'>
            <button
              type='button'
              onClick={() => setPanelOpen(true)}
              data-tip={`${COPY.mr.filesShow} (${shortcutLabel('filesPanel')})`}
              aria-label={COPY.mr.filesShow}
              className='grid size-8 place-items-center rounded-lg bg-white/6 text-foreground-muted ring-1 ring-white/8 transition-colors hover:bg-white/10 hover:text-foreground'
            >
              <FaList size={12} />
            </button>
            <span className='text-[11px] text-foreground-subtle tabular-nums'>
              {viewedCount}/{files.length}
            </span>
          </div>
        )}
        <aside
          style={{ width: dragWidth ?? panelWidth }}
          className={cn(
            'relative flex shrink-0 flex-col shadow-[inset_-1px_0_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]',
            !panelOpen && 'hidden'
          )}
        >
          <div
            onPointerDown={startResize}
            role='separator'
            aria-orientation='vertical'
            className='absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize hover:bg-white/10'
          />
          <div className='flex h-11 shrink-0 items-center gap-2 px-3'>
            <h2 className='text-[13px] font-semibold'>{COPY.mr.filesTitle}</h2>
            <span className='text-xs text-foreground-subtle tabular-nums'>{files.length}</span>
            <span className='flex-1' />
            <span className='flex gap-0.5 rounded-lg bg-white/4 p-0.5'>
              {(['flat', 'tree'] as const).map((view) => (
                <button
                  key={view}
                  type='button'
                  onClick={() => setFileView(view)}
                  data-tip={COPY.mr.fileView[view]}
                  aria-label={COPY.mr.fileView[view]}
                  aria-pressed={fileView === view}
                  className={cn(
                    'grid size-6 place-items-center rounded-md transition-colors',
                    fileView === view
                      ? 'bg-secondary text-foreground'
                      : 'text-foreground-subtle hover:text-foreground'
                  )}
                >
                  {view === 'flat' ? <FaList size={11} /> : <FaSitemap size={11} />}
                </button>
              ))}
            </span>
            <button
              type='button'
              onClick={() => setPanelOpen(false)}
              data-tip={`${COPY.mr.filesHide} (${shortcutLabel('filesPanel')})`}
              aria-label={COPY.mr.filesHide}
              className='grid size-7 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-white/6 hover:text-foreground'
            >
              <FaChevronLeft size={10} />
            </button>
          </div>
          <div className='flex flex-col gap-1.5 px-3 pb-2.5'>
            <div className='flex items-center gap-2 text-xs'>
              <span className='text-foreground-muted tabular-nums'>
                {COPY.mr.viewed.progress(viewedCount, files.length)}
              </span>
              <span className='flex-1' />
              <span className='font-mono'>
                <span className='text-positive'>+{totals.added}</span>
                <span className='ml-1.5 text-negative'>−{totals.removed}</span>
              </span>
            </div>
            <div className='h-1 overflow-hidden rounded-full bg-white/6'>
              <div
                style={{ width: `${files.length ? (viewedCount / files.length) * 100 : 0}%` }}
                className='h-full rounded-full bg-positive transition-[width] duration-300'
              />
            </div>
          </div>
          <FileFilterMenu
            query={query}
            onQuery={setQuery}
            filter={filter}
            onFilter={setFilter}
            counts={counts}
            patterns={Object.fromEntries(
              categories.map((category) => [category.id, category.patterns])
            )}
          />
          {fileView === 'tree' ? (
            <div className='min-h-0 flex-1 px-1 pb-3'>
              <FileTreeView
                key={viewedCount}
                files={listFiles}
                viewed={
                  new Set(files.filter((file) => isViewed(file.name)).map((file) => file.name))
                }
                onOpen={(path) => scrollToFile(fileAnchor(GROUP, path))}
              />
            </div>
          ) : (
            <ul className='min-h-0 flex-1 overflow-y-auto px-2 pb-3'>
              {listFiles.map((file) => {
                const stats = fileStats(file);
                const { dir, name } = splitPath(file.name);
                return (
                  <RowMenu
                    key={`${file.prevName ?? ''}>${file.name}`}
                    items={() => [
                      {
                        label: COPY.menus.copyPath,
                        onSelect: () => void navigator.clipboard.writeText(file.name)
                      },
                      {
                        label: isViewed(file.name) ? COPY.mr.viewed.unmark : COPY.menus.markViewed,
                        hidden: !whole,
                        onSelect: () => toggleViewed(file.name)
                      },
                      {
                        label: COPY.fileComments.action,
                        hidden: !canCommentOnFile,
                        onSelect: () => commentOnFile(file.name)
                      },
                      {
                        label: COPY.mr.hideFile,
                        onSelect: () => toggleHidden(file.name)
                      },
                      {
                        label: COPY.menus.scrollTo,
                        onSelect: () => scrollToFile(fileAnchor(GROUP, file.name))
                      }
                    ]}
                  >
                    <li>
                      <button
                        type='button'
                        onClick={() => scrollToFile(fileAnchor(GROUP, file.name))}
                        className='flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-[13px] transition-colors hover:bg-white/4'
                      >
                        <span className='min-w-0 flex-1 truncate'>
                          <span className='font-medium'>{name}</span>
                          <span className='ml-1.5 text-xs text-foreground-subtle'>{dir}</span>
                        </span>
                        {isViewed(file.name) && (
                          <span className='shrink-0 text-positive'>
                            <FaCheck size={10} />
                          </span>
                        )}
                        {flagsByFile.get(file.name)?.map((flag) => (
                          <FlagBadge key={flag.id} name={flag.name} severity={flag.severity} />
                        ))}
                        {categoryOf(categories, file.name) && (
                          <span className='shrink-0 text-[10.5px] text-foreground-subtle'>
                            {
                              COPY.settings.categories.names[categoryOf(categories, file.name)!.id]
                                .title
                            }
                          </span>
                        )}
                        {stats.added > 0 && (
                          <span className='font-mono text-xs text-positive'>+{stats.added}</span>
                        )}
                        {stats.removed > 0 && (
                          <span className='font-mono text-xs text-negative'>−{stats.removed}</span>
                        )}
                      </button>
                    </li>
                  </RowMenu>
                );
              })}
            </ul>
          )}
          {filter === 'all' && autoHidden > 0 && (
            <p className='px-4 pb-1 text-xs text-foreground-subtle'>
              {COPY.mr.hiddenByRules(autoHidden)}
            </p>
          )}
          {hidden.size > 0 && (
            <p className='px-4 pb-3 text-xs text-foreground-subtle'>
              {COPY.mr.hiddenCount(hidden.size)} ·{' '}
              <button
                type='button'
                onClick={() => setHiddenAll({ ...hiddenAll, [mrKey]: [] })}
                className='text-foreground-muted hover:text-foreground'
              >
                {COPY.mr.showHidden}
              </button>
            </p>
          )}
        </aside>
        <div className='flex min-w-0 flex-1 flex-col'>
          <div className='flex h-11 shrink-0 items-center gap-3 px-4 shadow-[inset_0_-1px_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'>
            <span className='min-w-0 truncate text-[13px] text-foreground-muted'>
              {COPY.mr.toolbarSummary(listFiles.length, reviewLines)}
            </span>
            <span className='flex-1' />
            <Segmented
              value={diffStyle}
              onChange={setStoredStyle}
              options={[
                { value: 'unified', label: COPY.settings.diff.unified },
                { value: 'split', label: COPY.settings.diff.split }
              ]}
            />
            <button
              type='button'
              aria-pressed={ignoreSpace}
              onClick={() => setIgnoreSpace(!ignoreSpace)}
              data-tip={`${COPY.mr.whitespaceHint} (${shortcutLabel('toggleWhitespace')})`}
              className={cn(
                'inline-flex h-[30px] items-center rounded-lg px-3 text-[12.5px] font-medium ring-1 transition-colors',
                ignoreSpace
                  ? 'bg-info/14 text-[#9CC3FA] ring-info/30'
                  : 'text-foreground-muted ring-white/8 hover:text-foreground'
              )}
            >
              {ignoreSpace ? COPY.mr.whitespaceHidden : COPY.mr.whitespace}
            </button>
            <LspChip status={lsp.status} />
            <span className='h-5 w-px bg-white/8' />
            <SubmitReview instanceId={instanceId} projectId={projectId} iid={iid} />
          </div>
          <section
            id='diff-scroll'
            className='flex min-w-0 flex-1 flex-col overflow-y-auto [overflow-anchor:none]'
          >
            <PatchView
              key={scope.kind === 'all' ? 'all' : `${sides?.from}:${sides?.to}`}
              patch={shownPatch ?? patch}
              group={GROUP}
              collapsedFor={(file) => {
                const stats = fileStats(file);
                return (
                  behaviorOf(file.name) === 'collapse' ||
                  (collapseLong > 0 && stats.added + stats.removed > collapseLong)
                );
              }}
              banner={(file) => (
                <>
                  <FlagBanner key={file.name} flags={flagsByFile.get(file.name)} />
                  {whole && (
                    <FileNotes
                      context={context}
                      file={{ name: file.name, prevName: file.prevName }}
                      composing={fileComposing === file.name}
                      onClose={() => setFileComposing(null)}
                    />
                  )}
                </>
              )}
              diffStyle={diffStyle}
              loadFiles={loader}
              media={media}
              lsp={lspUsable ? lsp : undefined}
              lspRef={loadHead}
              notesFor={notesFor}
              renderActions={
                whole
                  ? (file) => (
                      <>
                        {canCommentOnFile && (
                          <button
                            type='button'
                            onClick={() => commentOnFile(file.name)}
                            data-tip={`${COPY.fileComments.shortcutHint} (${shortcutLabel('commentOnFile')})`}
                            aria-label={COPY.fileComments.action}
                            className='grid size-7 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-white/6 hover:text-foreground'
                          >
                            <FaRegComment size={12} />
                          </button>
                        )}
                        <Checkbox
                          checked={isViewed(file.name)}
                          onChange={() => toggleViewed(file.name)}
                          label={COPY.mr.viewed.label}
                          tip={isViewed(file.name) ? COPY.mr.viewed.unmark : COPY.mr.viewed.mark}
                          className='px-2'
                        />
                      </>
                    )
                  : undefined
              }
              onLineComment={
                whole
                  ? (file, side, line) => setComposing({ path: file.name, side, line })
                  : undefined
              }
            />
          </section>
        </div>
      </div>
    </div>
  );
}
