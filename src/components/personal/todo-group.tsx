import { useEffect, useRef, useState } from 'react';

import { Reorder } from 'motion/react';

import type { PersonalItem } from '@/lib/bindings.gen';
import { usePersonalActions } from '@/lib/personal-queries';

import { TodoRow } from './todo-row';

/**
 * The todos of one place as a list the user can reorder: drag the handle, or press Alt with the
 * up and down arrows on a todo. `items` come in the order to show. Positions are saved for this
 * group only, so another place keeps its own order.
 */
export function TodoGroup({
  items,
  showScope,
  sortable,
  compact
}: {
  items: PersonalItem[];
  /** `true` shows where every todo lives. A place id shows it for todos on any other place. */
  showScope: boolean | string;
  sortable: boolean;
  compact?: boolean;
}) {
  const { update, remove, reorder } = usePersonalActions();
  const shown = items.map((item) => item.id).join(',');
  const parse = (text: string) => (text === '' ? [] : text.split(',').map(Number));
  const [order, setOrder] = useState<number[]>(() => parse(shown));
  const [synced, setSynced] = useState(shown);
  // A new list from outside (an item added, ticked, deleted or reordered elsewhere) wins.
  if (synced !== shown) {
    setSynced(shown);
    setOrder(parse(shown));
  }
  const latest = useRef(order);
  useEffect(() => {
    latest.current = order;
  });
  const byId = new Map(items.map((item) => [item.id, item]));

  const change = (next: number[]) => {
    latest.current = next;
    setOrder(next);
  };
  const save = () => {
    if (latest.current.join(',') !== shown) reorder.mutate(latest.current);
  };
  const move = (id: number, direction: -1 | 1) => {
    const at = latest.current.indexOf(id);
    const to = at + direction;
    if (at === -1 || to < 0 || to >= latest.current.length) return;
    const next = [...latest.current];
    next.splice(to, 0, ...next.splice(at, 1));
    change(next);
    reorder.mutate(next);
    // Moving a node in the page can drop the focus. Give it back to the same todo.
    requestAnimationFrame(() =>
      document.querySelector<HTMLButtonElement>(`[data-todo-id='${id}'] [data-todo-text]`)?.focus()
    );
  };

  return (
    <Reorder.Group
      as='ul'
      axis='y'
      values={order}
      onReorder={change}
      className={sortable ? 'flex flex-col pl-2' : 'flex flex-col'}
    >
      {order.map((id) => {
        const item = byId.get(id);
        if (!item) return null;
        return (
          <TodoRow
            key={id}
            item={item}
            showScope={
              typeof showScope === 'string'
                ? `${item.scopeKind}|${item.scopeKey}` !== showScope
                : showScope
            }
            sortable={sortable}
            compact={compact}
            onToggle={(done) => update.mutate({ id, patch: { done } })}
            onEdit={(body) => update.mutate({ id, patch: { body } })}
            onDue={(due) => update.mutate({ id, patch: { due } })}
            onPin={(pinned) => update.mutate({ id, patch: { pinned } })}
            onDelete={() => remove.mutate(id)}
            onMove={(direction) => move(id, direction)}
            onDragEnd={save}
          />
        );
      })}
    </Reorder.Group>
  );
}
