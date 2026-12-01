import type { ReactNode } from 'react';

import { FaCheck } from 'react-icons/fa';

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

type Action = {
  label: string;
  onSelect: () => void;
  destructive?: boolean;
  hidden?: boolean;
  /** Draws a tick, for the chosen one of a few. */
  checked?: boolean;
  /** A key hint at the right, such as `S`. */
  shortcut?: string;
};

export type MenuEntry =
  | 'separator'
  | Action
  | { label: string; submenu: Action[]; hidden?: boolean };

/**
 * A right-click menu for anything. The items are built when the menu opens, so a long list of
 * rows costs nothing until one is clicked.
 */
export function RowMenu({
  items,
  children,
  className,
  disabled
}: {
  items: () => MenuEntry[];
  children: ReactNode;
  className?: string;
  /** With nothing to offer, the menu is off and right-click does nothing. */
  disabled?: boolean;
}) {
  if (disabled) return <>{children}</>;
  return (
    <ContextMenu>
      <ContextMenuTrigger className={className}>{children}</ContextMenuTrigger>
      <ContextMenuContent className='min-w-48'>
        <MenuBody items={items} />
      </ContextMenuContent>
    </ContextMenu>
  );
}

function ActionItem({ entry }: { entry: Action }) {
  return (
    <ContextMenuItem
      variant={entry.destructive ? 'destructive' : undefined}
      onClick={entry.onSelect}
      className='justify-between gap-6'
    >
      {entry.label}
      {entry.shortcut && (
        <kbd className='ml-auto rounded bg-surface-3 px-1 font-sans text-[11px] text-foreground-muted'>
          {entry.shortcut}
        </kbd>
      )}
      {entry.checked && <FaCheck size={10} className='size-2.5 shrink-0 text-foreground-muted' />}
    </ContextMenuItem>
  );
}

function MenuBody({ items }: { items: () => MenuEntry[] }) {
  const list = items().filter((entry) => entry === 'separator' || !entry.hidden);
  return (
    <>
      {list.map((entry, index) => {
        if (entry === 'separator') return <ContextMenuSeparator key={`separator-${index}`} />;
        if ('submenu' in entry) {
          return (
            <ContextMenuSub key={entry.label}>
              <ContextMenuSubTrigger>{entry.label}</ContextMenuSubTrigger>
              <ContextMenuSubContent className='min-w-44'>
                {entry.submenu.map((item) => (
                  <ActionItem key={item.label} entry={item} />
                ))}
              </ContextMenuSubContent>
            </ContextMenuSub>
          );
        }
        return <ActionItem key={entry.label} entry={entry} />;
      })}
    </>
  );
}
