import { createFileRoute } from '@tanstack/react-router';
import { FaCheck, FaChevronLeft, FaList, FaRegComment, FaSitemap } from 'react-icons/fa';

import { FileTreeView } from '@/components/diff/file-tree-view';
import { PatchView } from '@/components/diff/lazy-patch-view';
import { LspChip } from '@/components/diff/lsp-chip';
import { fileAnchor, fileStats, splitPath } from '@/components/diff/patch-stats';
import { scrollToFile } from '@/components/diff/scroll-to-file';
import { Checkbox } from '@/components/global/checkbox';
import { FlagBadge } from '@/components/global/flag-badge';
import { FlagBanner } from '@/components/global/flag-banner';
import { RowMenu } from '@/components/global/row-menu';
import { Segmented } from '@/components/global/segmented';
import { categoryOf } from '@/lib/flags';
import { useHost } from '@/lib/hosts';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { FileFilterMenu } from './-components/file-filter';
import { FileNotes } from './-components/file-notes';
import { ScopeBar } from './-components/scope-bar';
import { SubmitReview } from './-components/submit-review';
import { GROUP } from './-lib/group';
import { useChangesFiles } from './-lib/use-changes-files';
import { useChangesNotes } from './-lib/use-changes-notes';
import { useChangesPatch } from './-lib/use-changes-patch';
import { useChangesScroll } from './-lib/use-changes-scroll';
import { useChangesSources } from './-lib/use-changes-sources';

export const Route = createFileRoute('/mr/$instance/$project/$iid/changes')({
  validateSearch: (search: Record<string, unknown>): { file?: string } => ({
    file: typeof search.file === 'string' ? search.file : undefined
  }),
  component: ChangesPage
});

function ChangesPage() {
  const params = Route.useParams();
  const instanceId = Number(params.instance);
  const projectId = Number(params.project);
  const iid = Number(params.iid);
  // A link from the pipeline page asks for one file. Wait for the files, then scroll to it.
  const { file: targetFile } = Route.useSearch();
  const {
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
  } = useChangesPatch({ instanceId, projectId, iid, targetFile });
  const host = useHost(instanceId);
  const {
    mrKey,
    isViewed,
    markViewed,
    toggleViewed,
    viewedCount,
    categories,
    collapseLong,
    openSince,
    behaviorOf,
    flagsByFile,
    totals,
    hiddenAll,
    setHiddenAll,
    hidden,
    toggleHidden,
    filter,
    setFilter,
    query,
    setQuery,
    counts,
    listFiles,
    autoHidden,
    shortcutKeys,
    shortcutLabel,
    reviewLines,
    ignoreSpace,
    setIgnoreSpace,
    viewedOnScroll,
    shownPatch
  } = useChangesFiles({ instanceId, projectId, iid, patch, discussions, files });

  const { canCommentOnFile, commentOnFile } = useChangesScroll({
    instanceId,
    instances,
    whole,
    setFileComposing,
    isViewed,
    markViewed,
    toggleViewed,
    listFiles,
    shortcutKeys,
    ignoreSpace,
    setIgnoreSpace,
    viewedOnScroll
  });
  const {
    panelWidth,
    panelOpen,
    setPanelOpen,
    dragWidth,
    startResize,
    loader,
    media,
    lsp,
    reviewedAt,
    sinceReview,
    newCommits
  } = useChangesSources({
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
  });

  const { context, notesFor } = useChangesNotes({
    instanceId,
    projectId,
    iid,
    detail,
    whole,
    discussions,
    drafts,
    actions,
    composing,
    setComposing,
    composeLine
  });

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
              lsp={lsp}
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
                  ? (file, { side, line, start }) =>
                      setComposing({
                        path: file.name,
                        side,
                        line,
                        start: host.commentRanges ? start : undefined
                      })
                  : undefined
              }
            />
          </section>
        </div>
      </div>
    </div>
  );
}
