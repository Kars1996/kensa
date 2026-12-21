import { useMemo } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { FaHistory } from 'react-icons/fa';

import { PatchView } from '@/components/diff/lazy-patch-view';
import { LspChip } from '@/components/diff/lsp-chip';
import {
  fileAnchor,
  fileStats,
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
import { commitDetailQuery, unpushedQuery } from '@/lib/queries';
import { fullMessage } from '@/lib/work-items';

import { COPY } from '@/constants';

import { fileLoader, mediaSource } from '../-lib/file-loader';
import { CommitWorkItems } from './commit-work-items';

type Props = { repoId: number; sha?: string };

/** One commit: its message, a list of its files, and the diff of every file in one scrolling list. */
export function CommitPane({ repoId, sha }: Props) {
  const [diffStyle] = useSetting('diffStyle');
  const navigate = useNavigate();
  // Show only the commits that touched the file, followed across renames.
  const showFileHistory = (path: string) =>
    void navigate({
      to: '/local/$repo/history',
      params: { repo: String(repoId) },
      search: (previous) => ({ ...previous, path, sha: undefined })
    });
  const { data } = useQuery({
    ...commitDetailQuery(repoId, sha ?? ''),
    enabled: Boolean(sha)
  });
  const { data: unpushed } = useQuery(unpushedQuery(repoId));
  const files = usePatchFiles(data?.patch);
  const media = useMemo(
    () => (sha ? mediaSource(repoId, { kind: 'commit', sha }) : undefined),
    [repoId, sha]
  );
  const loader = useMemo(
    () => (sha ? fileLoader(repoId, { kind: 'commit', sha }) : undefined),
    [repoId, sha]
  );
  const shownSha = data?.commit.sha ?? '';
  const lsp = useLsp({
    source: { kind: 'local', repoId },
    gitRef: shownSha,
    group: shownSha,
    files
  });

  if (!sha || !data) {
    return (
      <div className='grid flex-1 place-items-center p-8'>
        <p className='max-w-xs text-center text-[13px] text-foreground-subtle'>
          {sha ? COPY.localRepo.history.loadingCommit : COPY.localRepo.history.empty}
        </p>
      </div>
    );
  }
  const { commit, patch } = data;
  const totals = patchTotals(files);
  return (
    <>
      <header className='px-5 pt-4 pb-3'>
        <h2 className='text-[17px] leading-6 font-semibold tracking-tight'>
          <Private kind='branch'>{commit.summary}</Private>
        </h2>
        <p className='mt-0.5 font-mono text-xs text-foreground-subtle'>
          {commit.shortSha} · <Private kind='name'>{commit.author}</Private> ·{' '}
          {formatWhen(commit.committedAt)}
        </p>
        {commit.body && (
          <p className='mt-3 text-[13px] leading-5 whitespace-pre-wrap text-foreground-muted'>
            {commit.body}
          </p>
        )}
        {/* Without the list of unpushed commits nothing is known, and the host is not asked. */}
        <CommitWorkItems
          repoId={repoId}
          sha={commit.sha}
          message={fullMessage(commit)}
          pushed={
            unpushed !== undefined && !unpushed.commits.some((item) => item.sha === commit.sha)
          }
        />
        <p className='mt-2.5 flex min-h-6 items-center gap-3 text-xs text-foreground-muted'>
          <span>{COPY.localRepo.fileCount(files.length)}</span>
          <span className='font-mono'>
            <span className='text-positive'>+{totals.added}</span>{' '}
            <span className='text-negative'>−{totals.removed}</span>
          </span>
          <span className='ml-auto flex'>
            <LspChip status={lsp.status} size='sm' />
          </span>
        </p>
        {files.length > 1 && (
          <ul className='mt-3 max-h-40 overflow-y-auto rounded-lg bg-well p-1 ring-1 ring-line'>
            {files.map((file) => {
              const stats = fileStats(file);
              const { dir, name } = splitPath(file.name);
              return (
                <li key={`${file.prevName ?? ''}>${file.name}`} className='group/file relative'>
                  <RowMenu
                    items={() => [
                      {
                        label: COPY.localRepo.history.filters.fileHistory,
                        onSelect: () => showFileHistory(file.name)
                      },
                      {
                        label: COPY.localRepo.contextMenu.copyPath,
                        onSelect: () => void navigator.clipboard.writeText(file.name)
                      }
                    ]}
                  >
                    <button
                      type='button'
                      onClick={() => scrollToFile(fileAnchor(commit.sha, file.name))}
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
                  </RowMenu>
                  <button
                    type='button'
                    aria-label={COPY.localRepo.history.filters.fileHistory}
                    data-tip={COPY.localRepo.history.filters.fileHistory}
                    onClick={() => showFileHistory(file.name)}
                    className='absolute top-1 right-1 hidden size-5 place-items-center rounded bg-well text-foreground-subtle ring-1 ring-line transition-colors group-hover/file:grid hover:text-foreground'
                  >
                    <FaHistory size={10} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </header>
      <PatchView
        patch={patch}
        group={commit.sha}
        diffStyle={diffStyle}
        loadFiles={loader}
        media={media}
        lsp={lsp}
      />
    </>
  );
}
