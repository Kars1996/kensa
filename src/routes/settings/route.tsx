import { useEffect } from 'react';

import { createFileRoute, Link, Outlet, useLocation } from '@tanstack/react-router';

import { revealSetting } from '@/lib/settings-reveal';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { SettingsSearch } from './-components/settings-search';

export const Route = createFileRoute('/settings')({ component: SettingsLayout });

const NAV_ITEM = cn(
  'flex h-8 items-center gap-2 rounded-lg px-2.5 text-[13px] text-foreground-muted transition-colors',
  'hover:bg-white/4 hover:text-foreground',
  '[&.active]:bg-sidebar-active [&.active]:font-medium [&.active]:text-foreground',
  '[&.active]:shadow-[inset_0_1px_0_color-mix(in_srgb,var(--color-white)_4%,transparent)]'
);

function Heading({ children }: { children: string }) {
  return <p className='px-2.5 pt-4 pb-1 text-xs font-medium text-foreground-subtle'>{children}</p>;
}

function SettingsLayout() {
  const nav = COPY.settings.nav;
  const { pathname, hash } = useLocation({
    select: (location) => ({ pathname: location.pathname, hash: location.hash })
  });
  const onOverview = pathname.replace(/\/$/, '') === '/settings';
  // A search result opens a page with the row's anchor in the address. Scroll to that row.
  useEffect(() => (hash ? revealSetting(hash) : undefined), [hash, pathname]);
  return (
    <div className='flex min-h-0 flex-1 flex-col'>
      {!onOverview && (
        <div className='shrink-0 px-3 py-2.5 shadow-[inset_0_-1px_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'>
          <SettingsSearch className='mx-auto w-full max-w-[520px]' />
        </div>
      )}
      <div className='flex min-h-0 flex-1'>
        <nav
          aria-label={COPY.settings.title}
          className='flex w-[232px] shrink-0 flex-col overflow-y-auto p-3 shadow-[inset_-1px_0_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'
        >
          <Link
            to='/inbox'
            className='mb-1 flex h-8 items-center rounded-lg px-2.5 text-[13px] text-foreground-muted transition-colors hover:bg-white/4 hover:text-foreground'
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
          <Heading>{nav.account}</Heading>
          <Link to='/settings/profile' activeProps={{ className: 'active' }} className={NAV_ITEM}>
            {nav.profile}
          </Link>
          <Link
            to='/settings/notifications'
            activeProps={{ className: 'active' }}
            className={NAV_ITEM}
          >
            {nav.notifications}
          </Link>
          <Link to='/settings/keyboard' activeProps={{ className: 'active' }} className={NAV_ITEM}>
            {nav.keyboard}
          </Link>
          <Heading>{nav.review}</Heading>
          <Link to='/settings/diff' activeProps={{ className: 'active' }} className={NAV_ITEM}>
            {nav.diff}
          </Link>
          <Link to='/settings/flags' activeProps={{ className: 'active' }} className={NAV_ITEM}>
            {nav.flagRules}
          </Link>
          <Link
            to='/settings/categories'
            activeProps={{ className: 'active' }}
            className={NAV_ITEM}
          >
            {nav.fileCategories}
          </Link>
          <Link to='/settings/ai' activeProps={{ className: 'active' }} className={NAV_ITEM}>
            {nav.ai}
          </Link>
          <Link
            to='/settings/pull-requests'
            activeProps={{ className: 'active' }}
            className={NAV_ITEM}
          >
            {nav.pullRequests}
          </Link>
          <Heading>{nav.desktop}</Heading>
          <Link to='/settings/privacy' activeProps={{ className: 'active' }} className={NAV_ITEM}>
            {nav.privacy}
          </Link>
          <Link to='/settings/editor' activeProps={{ className: 'active' }} className={NAV_ITEM}>
            {nav.editor}
          </Link>
          <Heading>{nav.providers}</Heading>
          <Link
            to='/settings/connections'
            activeProps={{ className: 'active' }}
            className={NAV_ITEM}
          >
            {nav.connections}
          </Link>
          <Heading>{nav.general}</Heading>
          <Link to='/settings/general' activeProps={{ className: 'active' }} className={NAV_ITEM}>
            {nav.general}
          </Link>
        </nav>
        <section className='min-w-0 flex-1 overflow-y-auto'>
          <Outlet />
        </section>
      </div>
    </div>
  );
}
