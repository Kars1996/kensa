import { Link, useLocation } from '@tanstack/react-router';
import type { IconType } from 'react-icons';

import { RowMenu } from '@/components/global/row-menu';
import { SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import { useSetting } from '@/hooks/use-setting';
import { isMac } from '@/lib/platform';
import { type Visibility } from '@/lib/sidebar-items';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

export const HIGHLIGHT_TOP = isMac ? 22 : 14;

export const HIGHLIGHT_BOTTOM = 22;

export const NAV_BUTTON_CLASS = cn(
  'h-8 gap-2.5 rounded-lg px-2.5 text-[13px] text-foreground-muted',
  'hover:bg-sidebar-accent hover:text-foreground',
  // The top line is the design's sheen: a 1px highlight on the active row.
  'data-active:bg-sidebar-active data-active:font-medium data-active:text-foreground',
  'data-active:shadow-[inset_0_1px_0_color-mix(in_srgb,var(--color-white)_4%,transparent)]'
);

type ItemProps = {
  to:
    | '/inbox'
    | '/reviewing'
    | '/mine'
    | '/mentions'
    | '/flagged'
    | '/issues'
    | '/todos'
    | '/settings';
  icon: IconType;
  label: string;
  count?: number;
  /** A red dot: something here has not been looked at. */
  attention?: boolean;
  /** Set on the pages that can be customised. Right-click then offers visibility. */
  pageId?: string;
  onCustomize?: () => void;
};

export function SidebarItem({
  to,
  icon: Icon,
  label,
  count,
  attention,
  pageId,
  onCustomize
}: ItemProps) {
  const { pathname } = useLocation();
  const [visibility, setVisibility] = useSetting('sidebarVisibility');
  const [badge] = useSetting('sidebarBadge');
  const active = pathname === to || pathname.startsWith(`${to}/`);
  const mode: Visibility = (pageId ? visibility[pageId] : undefined) ?? 'always';
  const is = (value: Visibility) => mode === value;
  const choose = (value: Visibility) => pageId && setVisibility({ ...visibility, [pageId]: value });
  const has = (count ?? 0) > 0 || Boolean(attention);
  // A page set to "when it has items" stays while you are on it, so it does not vanish under you.
  if (mode === 'never' || (mode === 'active' && !has && !active)) return null;
  return (
    <RowMenu
      items={() => [
        {
          label: COPY.sidebar.customize.visibility,
          hidden: !pageId,
          submenu: [
            {
              label: COPY.sidebar.customize.always,
              checked: is('always'),
              onSelect: () => choose('always')
            },
            {
              label: COPY.sidebar.customize.active,
              checked: is('active'),
              onSelect: () => choose('active')
            },
            {
              label: COPY.sidebar.customize.never,
              checked: is('never'),
              onSelect: () => choose('never')
            }
          ]
        },
        {
          label: COPY.sidebar.customize.open,
          onSelect: () => onCustomize?.()
        }
      ]}
    >
      <SidebarMenuItem>
        <SidebarMenuButton
          isActive={active}
          render={<Link to={to} data-tab-path={to} data-tab-title={label} data-tab-link />}
          className={NAV_BUTTON_CLASS}
        >
          <Icon size={14} />
          <span className='flex-1 truncate'>{label}</span>
          {attention && (
            <span
              aria-label={COPY.sidebar.unread}
              className='size-2 shrink-0 rounded-full bg-negative shadow-[0_0_0_2px_var(--sidebar)]'
            />
          )}
          {badge === 'count' && count !== undefined && count > 0 && (
            <span className='text-xs text-foreground-subtle tabular-nums'>{count}</span>
          )}
          {badge === 'dot' && !attention && count !== undefined && count > 0 && (
            <span className='size-1.5 shrink-0 rounded-full bg-foreground-subtle' />
          )}
        </SidebarMenuButton>
      </SidebarMenuItem>
    </RowMenu>
  );
}
