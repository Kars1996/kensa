import { createFileRoute, Link, Outlet } from '@tanstack/react-router';

import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

export const Route = createFileRoute('/settings')({ component: SettingsLayout });

const NAV_ITEM = cn(
  'flex h-8 items-center gap-2 rounded-lg px-2.5 text-[13px] text-foreground-muted transition-colors',
  'hover:bg-white/4 hover:text-foreground',
  '[&.active]:bg-sidebar-active [&.active]:font-medium [&.active]:text-foreground',
  '[&.active]:shadow-[inset_0_1px_0_rgba(255,255,255,0.045)]'
);

function Heading({ children }: { children: string }) {
  return <p className='px-2.5 pt-4 pb-1 text-xs font-medium text-foreground-subtle'>{children}</p>;
}

function Soon({ label }: { label: string }) {
  return (
    <span className='flex h-8 items-center gap-2 px-2.5 text-[13px] text-foreground-subtle'>
      {label}
      <span className='rounded bg-white/6 px-1.5 py-px text-[10.5px]'>{COPY.settings.soon}</span>
    </span>
  );
}

function SettingsLayout() {
  const nav = COPY.settings.nav;
  return (
    <div className='flex min-h-0 flex-1'>
      <nav
        aria-label={COPY.settings.title}
        className='flex w-[232px] shrink-0 flex-col overflow-y-auto p-3 shadow-[inset_-1px_0_0_rgba(255,255,255,0.06)]'
      >
        <Link
          to='/inbox'
          className='mb-1 flex h-8 items-center rounded-lg px-2.5 text-[13px] text-foreground-muted transition-colors hover:bg-white/4 hover:text-foreground'
        >
          ← {COPY.settings.back}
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
        <Soon label={nav.flagRules} />
        <Soon label={nav.fileCategories} />
        <Heading>{nav.desktop}</Heading>
        <Link to='/settings/editor' activeProps={{ className: 'active' }} className={NAV_ITEM}>
          {nav.editor}
        </Link>
        <Heading>{nav.providers}</Heading>
        <Link to='/settings/connections' activeProps={{ className: 'active' }} className={NAV_ITEM}>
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
  );
}
