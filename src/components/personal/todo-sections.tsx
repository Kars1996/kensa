import { useMemo } from 'react';

import { useSetting } from '@/hooks/use-setting';
import type { PersonalItem } from '@/lib/bindings.gen';
import {
  groupByScope,
  scopeLabel,
  showsDone,
  sortItems,
  type ScopeRef
} from '@/lib/personal-model';

import { PERSONAL_COPY } from '@/constants';

import { ScopeChip } from './chips';
import { TodoGroup } from './todo-group';

export type CardFilter = 'open' | 'done' | 'all';

/** The todos that show, in order, by the filter and by the user's settings for sorting and done items. */
export function useVisibleTodos(items: PersonalItem[], filter: CardFilter) {
  const [sort] = useSetting('personalSort');
  const [doneMode] = useSetting('personalDoneMode');
  const [doneDays] = useSetting('personalDoneDays');
  return useMemo(() => {
    const todos = items.filter((item) => item.kind === 'todo');
    const shown = todos.filter((item) =>
      filter === 'done'
        ? item.done
        : filter === 'open'
          ? !item.done
          : showsDone(item, doneMode, doneDays)
    );
    return {
      list: sortItems(shown, sort),
      sortable: sort === 'manual'
    };
  }, [items, filter, sort, doneMode, doneDays]);
}

/**
 * The todos grouped by the place they were written. The place being viewed has no heading. Linked
 * places (the request of a branch, the issue of a request) get a heading with where they live.
 */
export function TodoSections({
  items,
  refs,
  filter,
  flat,
  compact
}: {
  items: PersonalItem[];
  refs: ScopeRef[];
  filter: CardFilter;
  /** One list with a chip on each row, for narrow places such as the strip beside the branch. */
  flat?: boolean;
  /** Narrow rows for a sidebar: the place and the date go under the text. */
  compact?: boolean;
}) {
  const { list, sortable } = useVisibleTodos(items, filter);
  const groups = useMemo(() => groupByScope(list, refs), [list, refs]);
  if (list.length === 0) return null;
  const hereId = refs[0] ? `${refs[0].kind}|${refs[0].key}` : '';

  if (flat) {
    return <TodoGroup items={list} showScope={hereId} sortable={sortable} compact />;
  }
  return (
    <div className='flex flex-col gap-2.5'>
      {groups.map((group) => {
        const isHere = `${group.scope.kind}|${group.scope.key}` === hereId;
        const label = scopeLabel(group.scope);
        return (
          <section key={`${group.scope.kind}|${group.scope.key}`} className='flex flex-col gap-0.5'>
            {(!isHere || groups.length > 1) && (
              <h3 className='flex h-6 items-center gap-1.5 px-1.5 text-[11px] font-medium text-foreground-subtle'>
                {isHere ? (
                  PERSONAL_COPY.place.here[group.scope.kind]
                ) : (
                  <>
                    {PERSONAL_COPY.place.on(group.scope.kind, '').trim()}
                    {group.scope.kind !== 'general' && (
                      <ScopeChip scope={group.scope} label={group.items[0]?.scopeLabel || label} />
                    )}
                  </>
                )}
              </h3>
            )}
            <TodoGroup
              items={group.items}
              showScope={false}
              sortable={sortable}
              compact={compact}
            />
          </section>
        );
      })}
    </div>
  );
}
