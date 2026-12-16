import type { ReactNode } from 'react';

import { revealItemInDir } from '@tauri-apps/plugin-opener';

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger
} from '@/components/ui/context-menu';
import { useOpenInEditor } from '@/hooks/use-open-in-editor';
import { useSetting } from '@/hooks/use-setting';
import type { ChangeEntry } from '@/lib/ipc';

import { COPY } from '@/constants';

import { ignoreOptions } from '../-lib/ignore-patterns';
import { useRepoActions } from '../-lib/use-repo-actions';
import type { FileSource } from './sources';

export type MenuTarget = { entry: ChangeEntry; source: FileSource };

const copy = COPY.localRepo.contextMenu;

type ItemsProps = {
  repoId: number;
  repoPath: string;
  getTargets: () => MenuTarget[];
  onDiscard: (entries: ChangeEntry[]) => void;
};

/** The items. They mount only when the menu opens, so closed rows cost nothing. */
function MenuItems({ repoId, repoPath, getTargets, onDiscard }: ItemsProps) {
  const targets = getTargets();
  const { stage, unstage, ignore } = useRepoActions(repoId);
  const unstagedTargets = targets.filter((target) => target.source !== 'staged');
  const stagedTargets = targets.filter((target) => target.source === 'staged');
  const options = ignoreOptions(
    targets.map(({ entry }) => ({ path: entry.path, tracked: entry.status !== 'untracked' }))
  );
  const paths = targets.map((target) => target.entry.path);
  const openInEditor = useOpenInEditor(repoId);
  const [editor] = useSetting('editor');

  const reveal = () => {
    const separator = repoPath.includes('\\') ? '\\' : '/';
    void revealItemInDir(`${repoPath}${separator}${paths[0].split('/').join(separator)}`);
  };

  return (
    <>
      {unstagedTargets.length > 0 && (
        <ContextMenuItem onClick={() => stage.mutate(unstagedTargets.map((t) => t.entry.path))}>
          {copy.stage(unstagedTargets.length)}
        </ContextMenuItem>
      )}
      {stagedTargets.length > 0 && (
        <ContextMenuItem onClick={() => unstage.mutate(stagedTargets.map((t) => t.entry.path))}>
          {copy.unstage(stagedTargets.length)}
        </ContextMenuItem>
      )}
      {unstagedTargets.length > 0 && (
        <ContextMenuItem
          variant='destructive'
          onClick={() => onDiscard(unstagedTargets.map((target) => target.entry))}
        >
          {copy.discard(unstagedTargets.length)}
        </ContextMenuItem>
      )}
      <ContextMenuSeparator />
      <ContextMenuSub>
        <ContextMenuSubTrigger>{copy.ignore}</ContextMenuSubTrigger>
        <ContextMenuSubContent>
          {options.map((option) => (
            <ContextMenuItem
              key={option.id}
              onClick={() => ignore.mutate({ patterns: option.patterns, untrack: option.untrack })}
            >
              {option.label}
            </ContextMenuItem>
          ))}
        </ContextMenuSubContent>
      </ContextMenuSub>
      <ContextMenuSeparator />
      <ContextMenuItem onClick={() => void navigator.clipboard.writeText(paths.join('\n'))}>
        {paths.length === 1 ? copy.copyPath : copy.copyPaths(paths.length)}
      </ContextMenuItem>
      {paths.length === 1 && <ContextMenuItem onClick={reveal}>{copy.reveal}</ContextMenuItem>}
      {paths.length === 1 && (
        <ContextMenuItem onClick={() => void openInEditor(paths[0])}>
          {COPY.editorOpen.openFile(COPY.editorOpen.names[editor])}
        </ContextMenuItem>
      )}
    </>
  );
}

type Props = {
  repoId: number;
  repoPath: string;
  /** The files the menu acts on. Called when the menu opens. */
  getTargets: () => MenuTarget[];
  onOpen: () => void;
  onDiscard: (entries: ChangeEntry[]) => void;
  className?: string;
  children: ReactNode;
};

/** A right-click menu for a changed file. With several files picked, it acts on all of them. */
export function FileContextMenu({
  repoId,
  repoPath,
  getTargets,
  onOpen,
  onDiscard,
  className,
  children
}: Props) {
  return (
    <ContextMenu>
      <ContextMenuTrigger className={className} onContextMenuCapture={onOpen}>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className='min-w-52'>
        <MenuItems
          repoId={repoId}
          repoPath={repoPath}
          getTargets={getTargets}
          onDiscard={onDiscard}
        />
      </ContextMenuContent>
    </ContextMenu>
  );
}
