import { useRef, type CSSProperties, type PointerEvent, type ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';

import { useSetting } from '@/hooks/use-setting';
import { statusQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY, REPO_LIST_MAX_WIDTH, REPO_LIST_MIN_WIDTH } from '@/constants';
import { SETTING_DEFAULTS } from '@/constants/settings';

import { ChecksPanel } from './checks-panel';

const TAB_CLASS = cn(
  'inline-flex h-7 flex-auto items-center justify-center gap-1.5 rounded-lg px-2 text-[12.5px] font-medium text-foreground-muted transition-colors',
  'hover:text-foreground @max-[18rem]:px-1.5',
  '[&.active]:bg-secondary [&.active]:text-foreground [&.active]:ring-1 ring-line-subtle'
);

function Tabs({ repoId }: { repoId: number }) {
  const { data: status } = useQuery(statusQuery(repoId));
  const count = status ? status.staged.length + status.unstaged.length : 0;
  const params = { repo: String(repoId) };
  return (
    <div className='flex gap-0.5 rounded-[10px] bg-well p-[3px] ring-1 ring-line'>
      <Link
        to='/local/$repo/changes'
        params={params}
        activeProps={{ className: 'active' }}
        className={TAB_CLASS}
      >
        {COPY.localRepo.tabs.changes}
        {count > 0 && (
          <span className='text-xs text-foreground-subtle tabular-nums @max-[18rem]:hidden'>
            {count}
          </span>
        )}
      </Link>
      <Link
        to='/local/$repo/history'
        params={params}
        activeProps={{ className: 'active' }}
        className={TAB_CLASS}
      >
        {COPY.localRepo.tabs.history}
      </Link>
      <Link
        to='/local/$repo/branches'
        params={params}
        activeProps={{ className: 'active' }}
        className={TAB_CLASS}
      >
        {COPY.localRepo.tabs.branches}
      </Link>
      <Link
        to='/local/$repo/preview'
        params={params}
        activeProps={{ className: 'active' }}
        className={TAB_CLASS}
      >
        {COPY.localRepo.tabs.preview}
      </Link>
    </div>
  );
}

type Props = { repoId: number; list: ReactNode; children: ReactNode };

/**
 * The two columns of the repo page: a list on the left and the diffs on the right.
 * The divider drags. It writes a CSS variable while moving, so React does not render per move.
 */
export function RepoSplit({ repoId, list, children }: Props) {
  const [storedWidth, saveWidth] = useSetting('repoListWidth');
  const savedWidth = Math.max(REPO_LIST_MIN_WIDTH, storedWidth);
  const rootRef = useRef<HTMLDivElement>(null);

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    const root = rootRef.current;
    if (!root || event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const left = root.getBoundingClientRect().left;
    let width = savedWidth;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const move = (moveEvent: globalThis.PointerEvent) => {
      width = Math.min(
        REPO_LIST_MAX_WIDTH,
        Math.max(REPO_LIST_MIN_WIDTH, Math.round(moveEvent.clientX - left))
      );
      root.style.setProperty('--list-width', `${width}px`);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      document.body.style.removeProperty('cursor');
      document.body.style.removeProperty('user-select');
      saveWidth(width);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };

  return (
    <div
      ref={rootRef}
      className='flex min-h-0 flex-1'
      style={{ '--list-width': `${savedWidth}px` } as CSSProperties}
    >
      <aside className='relative flex w-(--list-width) shrink-0 flex-col'>
        <div className='@container p-2.5'>
          <Tabs repoId={repoId} />
        </div>
        {list}
        <div
          role='separator'
          aria-orientation='vertical'
          aria-label={COPY.localRepo.resizeList}
          onPointerDown={startDrag}
          onDoubleClick={() => {
            const width = SETTING_DEFAULTS.repoListWidth;
            rootRef.current?.style.setProperty('--list-width', `${width}px`);
            saveWidth(width);
          }}
          className='group/handle absolute inset-y-0 -right-1 z-20 w-2 cursor-col-resize touch-none'
        >
          <span className='absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-surface-2 transition-colors duration-150 group-hover/handle:bg-white/20 group-active/handle:bg-info/60' />
        </div>
      </aside>
      <div className='flex min-w-0 flex-1 flex-col'>
        <section
          id='diff-scroll'
          className='flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto [overflow-anchor:none]'
        >
          {children}
        </section>
        <ChecksPanel repoId={repoId} />
      </div>
    </div>
  );
}
