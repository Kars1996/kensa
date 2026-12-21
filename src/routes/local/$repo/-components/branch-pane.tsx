import { useMemo, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { FaHistory, FaList, FaSitemap, FaTrashAlt } from 'react-icons/fa';

import { FileTreeView } from '@/components/diff/file-tree-view';
import { PatchView } from '@/components/diff/lazy-patch-view';
import { LspChip } from '@/components/diff/lsp-chip';
import {
  fileAnchor,
  fileStats,
  filterPatch,
  ignoreWhitespaceChanges,
  patchTotals,
  splitPath,
  usePatchFiles
} from '@/components/diff/patch-stats';
import { scrollToFile } from '@/components/diff/scroll-to-file';
import { Private } from '@/components/global/private';
import { RowMenu } from '@/components/global/row-menu';
import { useLsp } from '@/hooks/use-lsp';
import { useSetting } from '@/hooks/use-setting';
import { formatWhen } from '@/lib/format';
import type { BranchStat } from '@/lib/ipc';
import { branchDiffQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { fileLoader, mediaSource } from '../-lib/file-loader';
import { useRemoteDelete } from './remote-delete-dialog';

const COPY_BRANCHES = COPY.localRepo.branches;

type Props = { repoId: number; branch: BranchStat | undefined; detached: boolean };

function Empty({ text }: { text: string }) {
  return (
    <div className='grid flex-1 place-items-center p-8'>
      <p className='max-w-xs text-center text-[13px] text-foreground-subtle'>{text}</p>
    </div>
  );
}

/** One branch: everything it changes against its merge base with the base, in one scrolling list. */
export function BranchPane({ repoId, branch, detached }: Props) {
  const [diffStyle] = useSetting('diffStyle');
  const [fileView, setFileView] = useSetting('fileListView');
  const [ignoreSpace, setIgnoreSpace] = useSetting('ignoreWhitespace');
  const [query, setQuery] = useState('');
  const remoteDelete = useRemoteDelete(repoId);
  const base = branch?.base ?? '';
  const { data } = useQuery({
    ...branchDiffQuery(repoId, branch?.fullRef ?? '', base, branch?.tip ?? ''),
    enabled: Boolean(branch?.base)
  });
  const files = usePatchFiles(data?.patch);
  const needle = query.trim().toLowerCase();
  const listFiles = useMemo(
    () => files.filter((file) => file.name.toLowerCase().includes(needle)),
    [files, needle]
  );
  const shownPatch = useMemo(() => {
    if (data === undefined) return undefined;
    const filtered =
      needle === ''
        ? data.patch
        : filterPatch(data.patch, (path) => path.toLowerCase().includes(needle));
    return ignoreSpace ? ignoreWhitespaceChanges(filtered) : filtered;
  }, [data, needle, ignoreSpace]);
  const source = useMemo(
    () => (data ? ({ kind: 'range', base: data.mergeBase, head: data.tip } as const) : undefined),
    [data]
  );
  const loader = useMemo(() => (source ? fileLoader(repoId, source) : undefined), [repoId, source]);
  const media = useMemo(() => (source ? mediaSource(repoId, source) : undefined), [repoId, source]);
  const group = `branch:${branch?.tip ?? ''}`;
  const lsp = useLsp({ source: { kind: 'local', repoId }, gitRef: data?.tip ?? '', group, files });

  if (!branch) return <Empty text={detached ? COPY_BRANCHES.detached : COPY_BRANCHES.pick} />;
  if (!branch.base) return <Empty text={COPY_BRANCHES.noBase} />;
  if (!data) return <Empty text={COPY_BRANCHES.loadingDiff} />;

  const totals = patchTotals(files);
  return (
    <>
      <header className='px-5 pt-4 pb-3'>
        <h2 className='text-[17px] leading-6 font-semibold tracking-tight'>
          <Private kind='branch'>{COPY_BRANCHES.diffTitle(branch.name, branch.base)}</Private>
        </h2>
        <p className='mt-0.5 font-mono text-xs text-foreground-subtle'>
          {data.tip.slice(0, 7)} · <Private kind='name'>{branch.lastAuthor}</Private>
          {branch.lastCommitAt ? ` · ${formatWhen(branch.lastCommitAt)}` : ''}
        </p>
        <p className='mt-2.5 flex flex-wrap items-center gap-3 text-xs text-foreground-muted'>
          <span>{COPY_BRANCHES.ahead(branch.ahead)}</span>
          <span>{COPY_BRANCHES.behind(branch.behind)}</span>
          <span>{COPY.localRepo.fileCount(files.length)}</span>
          <span className='font-mono'>
            <span className='text-positive'>+{totals.added}</span>{' '}
            <span className='text-negative'>−{totals.removed}</span>
          </span>
          {/* Opens the history on the tip of the branch. */}
          <Link
            to='/local/$repo/history'
            params={{ repo: String(repoId) }}
            search={{ sha: branch.tip }}
            className='ml-auto inline-flex items-center gap-1.5 text-foreground-muted transition-colors hover:text-foreground'
          >
            <FaHistory size={10} />
            {COPY_BRANCHES.history}
          </Link>
          {branch.remote && (
            <button
              type='button'
              onClick={() => void remoteDelete.request(branch.name)}
              className='inline-flex items-center gap-1.5 text-negative transition-colors hover:text-negative/80'
            >
              <FaTrashAlt size={10} />
              {COPY_BRANCHES.deleteFromRemote}
            </button>
          )}
        </p>
        {files.length > 0 && (
          <div className='mt-3 flex items-center gap-2'>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={COPY_BRANCHES.filterFiles}
              aria-label={COPY_BRANCHES.filterFiles}
              className='h-7 min-w-0 flex-1 rounded-lg bg-well px-2.5 text-[13px] ring-1 ring-line outline-none placeholder:text-foreground-subtle focus:ring-info/50'
            />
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
              aria-pressed={ignoreSpace}
              onClick={() => setIgnoreSpace(!ignoreSpace)}
              data-tip={COPY.mr.whitespaceHint}
              className={cn(
                'inline-flex h-7 items-center rounded-lg px-3 text-[12.5px] font-medium ring-1 transition-colors',
                ignoreSpace
                  ? 'bg-info/14 text-[#9CC3FA] ring-info/30'
                  : 'text-foreground-muted ring-white/8 hover:text-foreground'
              )}
            >
              {ignoreSpace ? COPY.mr.whitespaceHidden : COPY.mr.whitespace}
            </button>
            <LspChip status={lsp.status} size='sm' />
          </div>
        )}
        {files.length > 0 &&
          (listFiles.length === 0 ? (
            <p className='mt-3 text-xs text-foreground-subtle'>{COPY_BRANCHES.noFiles}</p>
          ) : fileView === 'tree' ? (
            <div className='mt-3 h-56 overflow-hidden rounded-lg bg-well p-1 ring-1 ring-line'>
              <FileTreeView
                files={listFiles}
                viewed={new Set()}
                onOpen={(path) => scrollToFile(fileAnchor(group, path))}
              />
            </div>
          ) : (
            <ul className='mt-3 max-h-40 overflow-y-auto rounded-lg bg-well p-1 ring-1 ring-line'>
              {listFiles.map((file) => {
                const stats = fileStats(file);
                const { dir, name } = splitPath(file.name);
                return (
                  <RowMenu
                    key={`${file.prevName ?? ''}>${file.name}`}
                    items={() => [
                      {
                        label: COPY.localRepo.contextMenu.copyPath,
                        onSelect: () => void navigator.clipboard.writeText(file.name)
                      }
                    ]}
                  >
                    <li>
                      <button
                        type='button'
                        onClick={() => scrollToFile(fileAnchor(group, file.name))}
                        className='flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] transition-colors hover:bg-surface-1'
                      >
                        <span className='min-w-0 flex-1 truncate'>
                          <span className='font-medium'>{name}</span>
                          <span className='ml-1.5 text-xs text-foreground-subtle'>{dir}</span>
                        </span>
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
          ))}
      </header>
      {files.length === 0 ? (
        <Empty text={COPY_BRANCHES.noChanges} />
      ) : (
        <PatchView
          key={group}
          patch={shownPatch}
          group={group}
          diffStyle={diffStyle}
          loadFiles={loader}
          media={media}
          lsp={lsp}
        />
      )}
      {remoteDelete.dialog}
    </>
  );
}
