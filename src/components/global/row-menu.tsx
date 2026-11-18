import type { ReactNode } from 'react';

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger
} from '@/components/ui/context-menu';

export type MenuEntry =
  | 'separator'
  | { label: string; onSelect: () => void; destructive?: boolean; hidden?: boolean };

/**
 * A right-click menu for anything. The items are built when the menu opens, so a long list of
 * rows costs nothing until one is clicked.
 */
export function RowMenu({
  items,
  children,
  className
}: {
  items: () => MenuEntry[];
  children: ReactNode;
  className?: string;
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger className={className}>{children}</ContextMenuTrigger>
      <ContextMenuContent className='min-w-48'>
        <MenuBody items={items} />
      </ContextMenuContent>
    </ContextMenu>
  );
}

function MenuBody({ items }: { items: () => MenuEntry[] }) {
  const list = items().filter((entry) => entry === 'separator' || !entry.hidden);
  return (
    <>
      {list.map((entry, index) =>
        entry === 'separator' ? (
          <ContextMenuSeparator key={`separator-${index}`} />
        ) : (
          <ContextMenuItem
            key={entry.label}
            variant={entry.destructive ? 'destructive' : undefined}
            onClick={entry.onSelect}
          >
            {entry.label}
          </ContextMenuItem>
        )
      )}
    </>
  );
}
