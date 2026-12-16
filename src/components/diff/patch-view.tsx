import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { hydratePartialDiff } from '@pierre/diffs';
import type { FileDiffMetadata, FileDiffContentsLoader } from '@pierre/diffs';
import { FileDiff } from '@pierre/diffs/react';
import { FaChevronRight } from 'react-icons/fa';

import type { LspBinding } from '@/hooks/use-lsp';
import { useSetting } from '@/hooks/use-setting';
import { useResolvedTheme } from '@/hooks/use-theme';
import { logDiffProblem } from '@/lib/diff-report';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { DiffBoundary } from './diff-fallback';
import { DiffFindBar } from './diff-find-bar';
import { FileDownload } from './file-download';
import { FIND_CSS } from './find-highlight';
import { ImageDiff } from './image-diff';
import { isDownloadable, isImagePath, isVideoPath, type MediaSource } from './media';
import { hydrationFits } from './patch-repair';
import { fileAnchor, fileStats, patchOfFile, splitPath, usePatchFiles } from './patch-stats';
import { useSymbolInteraction } from './symbol-popover';
import { FindProvider, useDiffFind } from './use-diff-find';
import { useFindPaint } from './use-find-paint';
import { VideoDiff } from './video-diff';

// Match the Kōbō tokens. The renderer sets these variables itself, so !important wins.
const UNSAFE_CSS = `
* {
  --diffs-bg: #161615 !important;
  --diffs-bg-context: #161615 !important;
  --diffs-bg-separator: #1a1a19 !important;
  --diffs-fg: #d9d7d1 !important;
  --diffs-fg-number: #55534e !important;
  --diffs-addition-base: #5cc98a !important;
  --diffs-deletion-base: #f28b9b !important;
  --diffs-modified-base: #6ea8f7 !important;
  --diffs-font-family: var(--user-mono, 'Geist Mono Variable', ui-monospace, monospace) !important;
}
/* The rows that fold unchanged lines: one flat colour from edge to edge, no rounded corners. */
[data-separator],
[data-separator-wrapper],
[data-separator-content],
[data-expand-button],
[data-expand-up],
[data-expand-down],
[data-expand-both] {
  background-color: #1a1a19 !important;
  border-radius: 0 !important;
  border: 0 !important;
}
[data-separator='line-info'] {
  height: 28px;
  margin-block: 0 !important;
}
[data-separator-content] {
  font-family: 'Geist Variable', system-ui, sans-serif;
  font-size: 12px;
  color: #85837d;
  transition: color 120ms;
}
[data-expand-index] [data-separator-content]:hover {
  color: #d9d7d1;
  text-decoration: none;
}
[data-expand-button] {
  color: #85837d;
  transition:
    color 120ms,
    background-color 120ms;
}
[data-expand-button]:hover {
  color: #f2f1ee;
  background-color: #262624 !important;
}
`;

export type DiffStyle = 'unified' | 'split';

/** Something to draw under a line of the diff, such as a thread or a comment box. */
export type LineNote = {
  side: 'additions' | 'deletions';
  lineNumber: number;
  content: ReactNode;
  /** The first line of a comment on several lines. The note sits under `lineNumber`, the last one. */
  rangeStart?: number;
  /** Tints the lines the note talks about: the one line, or the whole range. */
  markLines?: boolean;
};

type LineMeta = { content: ReactNode };

type SectionProps = {
  file: FileDiffMetadata;
  /** The whole patch, for the raw view of a file that cannot be drawn. */
  patch?: string;
  group: string;
  diffStyle: DiffStyle;
  collapsible: boolean;
  loadFiles?: FileDiffContentsLoader;
  renderActions?: (file: FileDiffMetadata) => ReactNode;
  /** A strip under the file header, such as the flags this file tripped. */
  banner?: (file: FileDiffMetadata) => ReactNode;
  /** Files for which this is true start folded. */
  collapsedFor?: (file: FileDiffMetadata) => boolean;
  label?: string;
  notesFor?: (file: FileDiffMetadata) => LineNote[];
  onLineComment?: (file: FileDiffMetadata, side: 'additions' | 'deletions', line: number) => void;
  /** No file header, for a few lines of code inside another card. */
  bare?: boolean;
  /** Loads, plays and saves the pictures, videos and files of the diff. */
  media?: MediaSource;
  /** Language server answers for hover cards and go to definition. */
  lsp?: LspBinding;
  /** The commit whose files the diff shows. */
  lspRef?: string;
};

// The same rules for the light theme: each dark colour swapped for its light counterpart.
const LIGHT_SWAPS: Array<[string, string]> = [
  ['#161615', '#ffffff'],
  ['#1a1a19', '#f4f3ef'],
  ['#d9d7d1', '#2b2a27'],
  ['#55534e', '#b0aea8'],
  ['#5cc98a', '#1a8f50'],
  ['#f28b9b', '#c93a52'],
  ['#6ea8f7', '#2867cc'],
  ['#262624', '#e9e8e3'],
  ['#f2f1ee', '#141413']
];
const UNSAFE_CSS_LIGHT = LIGHT_SWAPS.reduce(
  (css, [dark, light]) => css.replaceAll(dark, light),
  UNSAFE_CSS
);

// Any other theme brings its own colours, so only the layout rules stay and the colours come from it.
const THEMED_FONT = `* {
  --diffs-font-family: var(--user-mono, 'Geist Mono Variable', ui-monospace, monospace) !important;
}
`;
const UNSAFE_CSS_THEMED = (
  THEMED_FONT + UNSAFE_CSS.slice(UNSAFE_CSS.indexOf('/* The rows that fold'))
)
  .replaceAll('#1a1a19', 'var(--diffs-bg-separator)')
  .replaceAll('#262624', 'var(--diffs-bg-separator)')
  .replaceAll('#85837d', 'var(--diffs-fg-number)')
  .replaceAll('#d9d7d1', 'var(--diffs-fg)')
  .replaceAll('#f2f1ee', 'var(--diffs-fg)');

// Rows are about 22px tall. This stands in for a diff that has not rendered yet.
const ROW_HEIGHT = 22;
// How far past the visible area a diff starts to render.
const RENDER_MARGIN = '1200px 0px';

/** CSS that tints the lines a comment covers, on the side it was written on. */
export function markedLinesCss(notes: LineNote[]): string {
  const selectors: string[] = [];
  for (const note of notes) {
    if (!note.markLines) continue;
    const first = Math.min(note.rangeStart ?? note.lineNumber, note.lineNumber);
    for (let line = first; line <= note.lineNumber; line += 1) {
      const at = `[data-line='${line}']`;
      selectors.push(
        note.side === 'additions'
          ? `[data-line-type='change-addition']${at}, [data-additions] [data-line-type='context']${at}, [data-unified] [data-line-type='context']${at}`
          : `[data-line-type='change-deletion']${at}, [data-deletions] [data-line-type='context']${at}`
      );
    }
  }
  if (selectors.length === 0) return '';
  return `${selectors.join(', ')} { box-shadow: inset 2px 0 0 #6ea8f7; background-image: linear-gradient(rgba(110, 168, 247, 0.12), rgba(110, 168, 247, 0.12)); }
`;
}

/** `true` once the element is near the scroll area. It then stays true. */
function useNearViewport(ref: React.RefObject<HTMLElement | null>) {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element || near) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          observer.disconnect();
        }
      },
      { root: document.getElementById('diff-scroll'), rootMargin: RENDER_MARGIN }
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, near]);
  return near;
}

const FileSection = memo(function FileSection({
  file,
  patch,
  group,
  diffStyle,
  collapsible,
  loadFiles,
  renderActions,
  banner,
  collapsedFor,
  label,
  notesFor,
  onLineComment,
  bare,
  media,
  lsp,
  lspRef
}: SectionProps) {
  const [open, setOpen] = useState(() => !collapsedFor?.(file));
  const bodyRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const near = useNearViewport(bodyRef);
  // Collapsing a file shrinks the page under the reader. If its header is stuck at the top,
  // put the header back where the file starts, so the view does not jump to another file.
  const toggle = () => {
    const section = sectionRef.current;
    const scroller = document.getElementById('diff-scroll');
    const stuck =
      open &&
      section &&
      scroller &&
      section.getBoundingClientRect().top < scroller.getBoundingClientRect().top;
    setOpen((value) => !value);
    if (!stuck) return;
    requestAnimationFrame(() => {
      scroller.scrollTop +=
        section.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    });
  };
  // A patch holds only a few lines around each change. With the full file, the diff knows how
  // many lines are hidden and can expand them.
  // A file that only moved has no hunks, so there is nothing to expand and nothing to load.
  const moved = file.hunks.length === 0 && Boolean(file.prevName);
  const needsFiles =
    Boolean(loadFiles) && file.type !== 'new' && file.type !== 'deleted' && file.hunks.length > 0;
  const [hydrated, setHydrated] = useState<FileDiffMetadata | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!near || !needsFiles || !loadFiles) return;
    let current = true;
    loadFiles(file)
      .then((files) => {
        if (!current) return;
        // Full files that do not fit the hunks make the renderer throw. This happens when a file
        // could not be read, or when the old side was read at another commit than the diff used.
        // Then the patch draws alone, and its unchanged lines cannot expand.
        if (!hydrationFits(file, files)) {
          logDiffProblem(
            file.name,
            new Error('The full files do not fit the hunks of the patch.'),
            patchOfFile(patch ?? '', file.name)
          );
          setFailed(true);
          return;
        }
        setHydrated(hydratePartialDiff('clone', file, files));
      })
      .catch((error: unknown) => {
        if (!current) return;
        logDiffProblem(file.name, error, patchOfFile(patch ?? '', file.name));
        setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [near, needsFiles, loadFiles, file, patch]);
  const ready = near && (!needsFiles || hydrated !== null || failed);
  const openFile = useCallback(() => setOpen(true), []);
  useFindPaint({
    anchor: fileAnchor(group, file.name),
    name: file.name,
    section: sectionRef,
    open: open || Boolean(bare),
    ready,
    openFile
  });
  const estimate =
    (diffStyle === 'split' ? file.splitLineCount : file.unifiedLineCount) * ROW_HEIGHT;
  const shownAsMedia = Boolean(media && (isImagePath(file.name) || isVideoPath(file.name)));
  const { dir, name } = splitPath(file.name);
  const stats = fileStats(file);
  const [wrap] = useSetting('diffWrap');
  const light = useResolvedTheme() === 'light';
  const [darkTheme] = useSetting('diffThemeDark');
  const [lightTheme] = useSetting('diffThemeLight');
  const [background] = useSetting('diffThemeBackground');
  const [lineNumbers] = useSetting('diffLineNumbers');
  const [indicators] = useSetting('diffIndicators');
  const [highlight] = useSetting('diffHighlight');
  const [fontSize] = useSetting('diffFontSize');
  const [tabSize] = useSetting('diffTabSize');
  const chosen = light ? lightTheme : darkTheme;
  const notes = useMemo(() => notesFor?.(file) ?? [], [notesFor, file]);
  const markedCss = useMemo(() => markedLinesCss(notes), [notes]);
  const symbols = useSymbolInteraction(lsp, file.name, lspRef ?? '');
  const options = useMemo(
    () => ({
      theme: chosen,
      disableLineNumbers: !lineNumbers,
      diffIndicators: indicators,
      lineDiffType: highlight,
      themeType: light ? 'light' : 'dark',
      diffStyle,
      overflow: wrap ? 'wrap' : 'scroll',
      disableFileHeader: true,
      // Let a drawing error reach the boundary of the file. By default the library catches it
      // and prints its text and stack inside the diff, where nothing else can react to it.
      disableErrorHandling: true,
      preferredHighlighter: 'highlights',
      ...(symbols.active
        ? {
            onTokenEnter: symbols.onTokenEnter,
            onTokenLeave: symbols.onTokenLeave,
            onTokenClick: symbols.onTokenClick
          }
        : {}),
      enableGutterUtility: Boolean(onLineComment),
      onGutterUtilityClick: (range: { start: number; side?: 'additions' | 'deletions' }) =>
        onLineComment?.(file, range.side ?? 'additions', range.start),
      // Pierre themes and the app background keep the design's colours. A theme's own background brings its own.
      unsafeCSS:
        (chosen.startsWith('pierre-') || background === 'app'
          ? light
            ? UNSAFE_CSS_LIGHT
            : UNSAFE_CSS
          : UNSAFE_CSS_THEMED) +
        markedCss +
        FIND_CSS +
        `
* { --diffs-font-size: ${fontSize}px !important; --diffs-line-height: ${Math.round(fontSize * 1.75)}px !important; --diffs-tab-size: ${tabSize} !important; }`
    }),
    [
      diffStyle,
      onLineComment,
      file,
      wrap,
      light,
      chosen,
      background,
      lineNumbers,
      indicators,
      highlight,
      fontSize,
      tabSize,
      markedCss,
      symbols.active,
      symbols.onTokenEnter,
      symbols.onTokenLeave,
      symbols.onTokenClick
    ]
  ) as React.ComponentProps<typeof FileDiff>['options'];

  return (
    <section
      ref={sectionRef}
      id={fileAnchor(group, file.name)}
      className='scroll-mt-12 border-b border-white/6 last:border-b-0'
    >
      {!bare && (
        <div className='sticky top-0 z-10 flex h-9 items-center bg-inset pr-2 shadow-[inset_0_-1px_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'>
          <button
            type='button'
            disabled={!collapsible}
            aria-expanded={open}
            onClick={toggle}
            className={cn(
              'flex h-full min-w-0 flex-1 items-center gap-2 px-4 text-left',
              collapsible && 'transition-colors hover:bg-white/3'
            )}
          >
            {collapsible && (
              <FaChevronRight
                size={9}
                className={cn(
                  'shrink-0 text-foreground-subtle transition-transform duration-200',
                  open && 'rotate-90'
                )}
              />
            )}
            <span className='min-w-0 flex-1 truncate text-[13px]'>
              <span className='font-medium'>{name}</span>
              <span className='ml-2 font-mono text-xs text-foreground-subtle'>
                {file.prevName ? `${file.prevName} → ${dir}` : dir}
              </span>
            </span>
            {stats.added > 0 && (
              <span className='font-mono text-xs text-positive'>+{stats.added}</span>
            )}
            {stats.removed > 0 && (
              <span className='font-mono text-xs text-negative'>−{stats.removed}</span>
            )}
          </button>
          {label && (
            <span className='mr-1 rounded-md bg-white/6 px-1.5 py-0.5 text-[11px] text-foreground-muted'>
              {label}
            </span>
          )}
          {media && isDownloadable(file) && (
            <div className='flex items-center pl-1'>
              <FileDownload file={file} media={media} />
            </div>
          )}
          {renderActions && (
            <div className='flex items-center gap-1 pl-2'>{renderActions(file)}</div>
          )}
        </div>
      )}
      {!bare && open && banner?.(file)}
      {(open || bare) && (
        <div ref={bodyRef} style={ready ? undefined : { minHeight: estimate }}>
          {ready && media && isImagePath(file.name) && <ImageDiff file={file} media={media} />}
          {ready && media && isVideoPath(file.name) && <VideoDiff file={file} media={media} />}
          {ready && moved && (
            <p className='px-4 py-4 text-[13px] text-foreground-muted'>
              {COPY.localRepo.fileMoved(file.prevName ?? '', file.name)}
            </p>
          )}
          {ready && !moved && !(shownAsMedia && file.hunks.length === 0) && (
            <DiffBoundary
              key={hydrated ? 'hydrated' : 'plain'}
              name={file.name}
              getPatch={() => patchOfFile(patch ?? '', file.name)}
              retry={() =>
                // Drawing with the full file failed. Draw the patch alone, which the repair keeps
                // safe. If that fails too, the fallback with the raw patch shows.
                hydrated ? (
                  <DiffBoundary
                    name={file.name}
                    getPatch={() => patchOfFile(patch ?? '', file.name)}
                  >
                    <FileDiff<LineMeta> fileDiff={file} options={options as never} />
                  </DiffBoundary>
                ) : null
              }
            >
              <FileDiff<LineMeta>
                fileDiff={hydrated ?? file}
                options={options as never}
                lineAnnotations={notes.map((note) => ({
                  side: note.side,
                  lineNumber: note.lineNumber,
                  metadata: { content: note.content }
                }))}
                renderAnnotation={(annotation) => annotation.metadata?.content}
              />
            </DiffBoundary>
          )}
        </div>
      )}
      {symbols.card}
    </section>
  );
});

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
  /** Called when the user presses the + on a line. Setting it turns the + on. */
  onLineComment?: (file: FileDiffMetadata, side: 'additions' | 'deletions', line: number) => void;
  bare?: boolean;
  media?: MediaSource;
  lsp?: LspBinding;
  lspRef?: string;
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
  lsp,
  lspRef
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
              lspRef={lspRef}
            />
          ))}
        </div>
      </FindProvider>
    </DiffBoundary>
  );
}
