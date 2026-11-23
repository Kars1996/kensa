import { useMemo } from 'react';

import type { FileDiffMetadata } from '@pierre/diffs';
import type { GitStatusEntry } from '@pierre/trees';
import { FileTree, useFileTree } from '@pierre/trees/react';

import { fileStats } from './patch-stats';

type Props = {
  files: FileDiffMetadata[];
  viewed: ReadonlySet<string>;
  onOpen: (path: string) => void;
};

const TREE_STYLE = {
  height: '100%',
  '--trees-fg-override': 'var(--color-foreground)',
  '--trees-bg-override': 'transparent',
  '--trees-selected-bg-override': 'color-mix(in srgb, var(--color-white) 6%, transparent)',
  '--trees-border-color-override': 'transparent'
} as React.CSSProperties;

function statusOf(file: FileDiffMetadata): GitStatusEntry['status'] {
  if (file.type === 'new') return 'added';
  if (file.type === 'deleted') return 'deleted';
  if (file.type === 'rename-pure' || file.type === 'rename-changed') return 'renamed';
  return 'modified';
}

/** The changed files as a folder tree. Clicking a file scrolls the diff to it. */
export function FileTreeView({ files, viewed, onOpen }: Props) {
  const paths = useMemo(() => files.map((file) => file.name), [files]);
  const stats = useMemo(() => new Map(files.map((file) => [file.name, fileStats(file)])), [files]);
  const gitStatus = useMemo(
    () => files.map((file): GitStatusEntry => ({ path: file.name, status: statusOf(file) })),
    [files]
  );
  const { model } = useFileTree({
    paths,
    gitStatus,
    initialExpansion: 'open',
    flattenEmptyDirectories: true,
    onSelectionChange: (selected) => {
      const path = selected[0];
      if (path !== undefined && stats.has(path)) onOpen(path);
    },
    renderRowDecoration: ({ item }) => {
      const entry = stats.get(item.path);
      if (!entry) return null;
      const parts = [
        ...(viewed.has(item.path) ? [{ text: '✓ ', color: 'var(--color-positive)' }] : []),
        ...(entry.added > 0 ? [{ text: `+${entry.added} `, color: 'var(--color-positive)' }] : []),
        ...(entry.removed > 0
          ? [{ text: `−${entry.removed}`, color: 'var(--color-negative)' }]
          : [])
      ];
      return parts.length > 0 ? { text: parts.map((part) => part.text).join(''), parts } : null;
    }
  });
  return <FileTree model={model} style={TREE_STYLE} />;
}
