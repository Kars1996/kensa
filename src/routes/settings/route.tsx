import { useEffect } from 'react';

import { createFileRoute, Link, Outlet, useLocation } from '@tanstack/react-router';
import { FaSearch } from 'react-icons/fa';

import { useSettingsPages } from '@/hooks/use-open-setting';
import { revealSetting } from '@/lib/settings-reveal';
import { useShellActions } from '@/lib/shell-context';
import { useShortcuts } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';

import { COPY, PERSONAL_COPY } from '@/constants';

export const Route = createFileRoute('/settings')({ component: SettingsLayout });

const NAV_ITEM = cn(
  'flex h-8 items-center gap-2 rounded-lg px-2.5 text-[13px] text-foreground-muted transition-colors',
  'hover:bg-surface-1 hover:text-foreground',
  '[&.active]:bg-sidebar-active [&.active]:font-medium [&.active]:text-foreground',
  '[&.active]:shadow-[inset_0_1px_0_color-mix(in_srgb,var(--color-white)_4%,transparent)]'
);

function Heading({ children }: { children: string }) {
  return <p className='px-2.5 pt-4 pb-1 text-xs font-medium text-foreground-subtle'>{children}</p>;
}

/** The settings navigation: every page the registry lists, under its group heading. */
function SettingsNav() {
  const nav = COPY.settings.nav;
  const pages = useSettingsPages();
  const { openSettingsSearch } = useShellActions();
  const { label } = useShortcuts();
  // Groups keep the order of the page list.
  const groups = [...new Set(pages.map((page) => page.group))];
  return (
    <nav
      aria-label={COPY.settings.title}
      className='flex w-[232px] shrink-0 flex-col overflow-y-auto p-3 edge-r'
    >
      <Link
        to='/inbox'
        className='mb-1 flex h-8 items-center rounded-lg px-2.5 text-[13px] text-foreground-muted transition-colors hover:bg-surface-1 hover:text-foreground'
      >
        ← {COPY.settings.back}
      </Link>
      <Link
        to='/settings'
        activeOptions={{ exact: true }}
        activeProps={{ className: 'active' }}
        className={NAV_ITEM}
      >
        {nav.overview}
      </Link>
      {groups.map((group) => (
        <div key={group} className='flex flex-col'>
          <Heading>{group}</Heading>
          {pages
            .filter((page) => page.group === group)
            .map((page) => (
              // Pages may be missing from this build, so their paths are not in the typed list.
              <Link
                key={page.id}
                to={page.path as never}
                activeProps={{ className: 'active' }}
                className={NAV_ITEM}
              >
                {page.title}
              </Link>
            ))}
        </div>
      ))}
      <button
        type='button'
        onClick={openSettingsSearch}
        className='mt-auto flex h-8 shrink-0 items-center gap-2 rounded-lg px-2.5 pt-0 text-[12.5px] text-foreground-subtle transition-colors hover:bg-surface-1 hover:text-foreground-muted'
      >
        <FaSearch size={11} />
        <span className='flex-1 text-left'>{COPY.settings.searchHint}</span>
        <kbd className='rounded bg-surface-2 px-1.5 py-0.5 font-sans text-[11px]'>
          {label('settingsSearch')}
        </kbd>
      </button>
    </nav>
  );
}

function SettingsLayout() {
  const { pathname, hash } = useLocation({
    select: (location) => ({ pathname: location.pathname, hash: location.hash })
  });
  // A search result opens a page with the row's anchor in the address. Scroll to that row.
  useEffect(() => (hash ? revealSetting(hash) : undefined), [hash, pathname]);
  return (
    <div className='flex min-h-0 flex-1'>
      <SettingsNav />
      <section className='min-w-0 flex-1 overflow-y-auto'>
        <Outlet />
      </section>
    </div>
  );
}
