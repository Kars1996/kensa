import { useCallback, useMemo, useRef, type ReactNode } from 'react';

import type { FileDiffMetadata, FileDiffContentsLoader } from '@pierre/diffs';

import type { LspBinding } from '@/hooks/use-lsp';

import { DiffBoundary } from './diff-fallback';
import { DiffFindBar } from './diff-find-bar';
import { type DiffStyle, FileSection, type LineNote, type PickedLines } from './file-section';
import { type MediaSource } from './media';
import { fileAnchor, usePatchFiles } from './patch-stats';
import { FindProvider, useDiffFind } from './use-diff-find';

type Props = {
  patch: string | undefined;
  /** Names the group in element ids, so two lists can hold the same path. */
  group: string;
  diffStyle: DiffStyle;
  collapsible?: boolean;
  /** Loads full file text so a user can expand unchanged lines. */
  loadFiles?: FileDiffContentsLoader;
  renderActions?: (file: FileDiffMetadata) => ReactNode;
  banner?: (file: FileDiffMetadata) => ReactNode;
  collapsedFor?: (file: FileDiffMetadata) => boolean;
  /** A small tag in every file header, for example `Staged`. */
  label?: string;
  /** Threads and comment boxes to draw under lines of each file. */
  notesFor?: (file: FileDiffMetadata) => LineNote[];
  /** Called when the user presses the + on a line or drags it over several. Setting it turns the + on. */
  onLineComment?: (file: FileDiffMetadata, lines: PickedLines) => void;
  bare?: boolean;
  media?: MediaSource;
  /** Hover cards and go to definition, from `useLsp`. */
  lsp?: LspBinding;
};

/** Render every file of a git patch with @pierre/diffs, each under a slim header. */
export default function PatchView({
  patch,
  group,
  diffStyle,
  collapsible = true,
  loadFiles,
  renderActions,
  banner,
  collapsedFor,
  label,
  notesFor,
  onLineComment,
  bare,
  media,
  lsp
}: Props) {
  const files = usePatchFiles(patch);
  const names = useMemo(() => files.map((file) => file.name), [files]);
  const anchorOf = useCallback((name: string) => fileAnchor(group, name), [group]);
  const wrapper = useRef<HTMLDivElement>(null);
  const find = useDiffFind({ patch, names, anchorOf, enabled: !bare, wrapper });
  return (
    <DiffBoundary name='(diff)' getPatch={() => patch}>
      <FindProvider value={find.share}>
        <div
          ref={wrapper}
          data-diff-find={bare ? undefined : ''}
          className='flex flex-col'
          onKeyDown={(event) => {
            if (event.key === 'Escape' && find.open) find.close();
          }}
        >
          {find.open && (
            <div className='pointer-events-none sticky top-2 z-30 -mb-px flex h-0 justify-end overflow-visible pr-4'>
              <DiffFindBar {...find.bar} />
            </div>
          )}
          {files.map((file) => (
            <FileSection
              key={`${file.prevName ?? ''}>${file.name}`}
              file={file}
              patch={patch}
              group={group}
              diffStyle={diffStyle}
              collapsible={collapsible}
              loadFiles={loadFiles}
              renderActions={renderActions}
              banner={banner}
              collapsedFor={collapsedFor}
              label={label}
              notesFor={notesFor}
              onLineComment={onLineComment}
              bare={bare}
              media={media}
              lsp={lsp}
            />
          ))}
        </div>
      </FindProvider>
    </DiffBoundary>
  );
}
