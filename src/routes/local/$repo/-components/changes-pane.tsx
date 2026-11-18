import { useCallback, useEffect, useMemo } from 'react';

import { useQuery } from '@tanstack/react-query';
import { FaMinus, FaPlus } from 'react-icons/fa';

import { PatchView } from '@/components/diff/lazy-patch-view';
import { fileAnchor, usePatchFiles } from '@/components/diff/patch-stats';
import { scrollToFile } from '@/components/diff/scroll-to-file';
import { useRepoActions } from '@/hooks/use-repo-actions';
import { useSetting } from '@/hooks/use-setting';
import { fileLoader, imageLoader } from '@/lib/file-loader';
import { changesPatchQuery } from '@/lib/queries';

import { COPY } from '@/constants';

import { groupOf, type FileSource } from './sources';

type Props = { repoId: number; file?: string; source?: FileSource };

const ACTION_CLASS =
  'grid size-6 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-white/10 hover:text-foreground';

/** Every change in the working tree in one scrolling list, staged first. */
export function ChangesPane({ repoId, file, source }: Props) {
  const [diffStyle] = useSetting('diffStyle');
  const { stage, unstage } = useRepoActions(repoId);
  const { data: stagedPatch } = useQuery(changesPatchQuery(repoId, true));
  const { data: unstagedPatch } = useQuery(changesPatchQuery(repoId, false));
  const stagedFiles = usePatchFiles(stagedPatch);
  const unstagedFiles = usePatchFiles(unstagedPatch);

  // Stable functions let the file sections skip a render when only the shell changes.
  const { mutate: stageFiles } = stage;
  const { mutate: unstageFiles } = unstage;
  const renderStage = useCallback(
    (item: { name: string }) => (
      <button
        type='button'
        aria-label={COPY.localRepo.changes.stage}
        data-tip={COPY.localRepo.changes.stage}
        onClick={() => stageFiles([item.name])}
        className={ACTION_CLASS}
      >
        <FaPlus size={10} />
      </button>
    ),
    [stageFiles]
  );
  const renderUnstage = useCallback(
    (item: { name: string }) => (
      <button
        type='button'
        aria-label={COPY.localRepo.changes.unstage}
        data-tip={COPY.localRepo.changes.unstage}
        onClick={() => unstageFiles([item.name])}
        className={ACTION_CLASS}
      >
        <FaMinus size={10} />
      </button>
    ),
    [unstageFiles]
  );

  const stagedLoader = useMemo(() => fileLoader(repoId, { kind: 'staged' }), [repoId]);
  const unstagedLoader = useMemo(() => fileLoader(repoId, { kind: 'unstaged' }), [repoId]);
  const stagedImages = useMemo(() => imageLoader(repoId, { kind: 'staged' }), [repoId]);
  const unstagedImages = useMemo(() => imageLoader(repoId, { kind: 'unstaged' }), [repoId]);

  // Picking a file in the list scrolls its diff into view.
  useEffect(() => {
    if (!file || !source) return;
    scrollToFile(fileAnchor(groupOf(source), file));
  }, [file, source, stagedFiles.length, unstagedFiles.length]);

  const loaded = stagedPatch !== undefined && unstagedPatch !== undefined;
  if (loaded && stagedFiles.length === 0 && unstagedFiles.length === 0) {
    return (
      <div className='grid flex-1 place-items-center p-8'>
        <p className='max-w-xs text-center text-[13px] text-foreground-subtle'>
          {COPY.localRepo.changes.empty}
        </p>
      </div>
    );
  }

  return (
    <>
      {stagedFiles.length > 0 && (
        <>
          <PatchView
            patch={stagedPatch}
            group='staged'
            label={COPY.localRepo.changes.stagedTag}
            diffStyle={diffStyle}
            loadFiles={stagedLoader}
            loadImage={stagedImages}
            renderActions={renderUnstage}
          />
        </>
      )}
      {unstagedFiles.length > 0 && (
        <>
          <PatchView
            patch={unstagedPatch}
            group='unstaged'
            diffStyle={diffStyle}
            loadFiles={unstagedLoader}
            loadImage={unstagedImages}
            renderActions={renderStage}
          />
        </>
      )}
    </>
  );
}
