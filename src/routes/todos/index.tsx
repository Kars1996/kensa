import { useMemo, useState } from 'react';

import { createFileRoute } from '@tanstack/react-router';
import { FaCheck, FaExternalLinkAlt } from 'react-icons/fa';

import { Private } from '@/components/global/private';
import { Segmented } from '@/components/global/segmented';
import { toast } from '@/components/global/toaster';
import { ScopeChip } from '@/components/personal/chips';
import { TodoAdder } from '@/components/personal/todo-adder';
import { TodoGroup } from '@/components/personal/todo-group';
import { Button } from '@/components/ui/button';
import { usePersonalJump } from '@/hooks/use-personal-jump';
import { useSetting } from '@/hooks/use-setting';
import type { PersonalItem } from '@/lib/bindings.gen';
import { commands, describeError } from '@/lib/ipc';
import {
  matchesFilter,
  scopeId,
  scopeLabel,
  sortItems,
  type ScopeKind,
  type ScopeRef,
  type TodoFilter
} from '@/lib/personal-model';
import { usePersonalTodos } from '@/lib/personal-queries';

import { PERSONAL_COPY } from '@/constants';

export const Route = createFileRoute('/todos/')({ component: TodosPage });

const copy = PERSONAL_COPY.page;
const KIND_ORDER: Record<string, number> = { request: 0, issue: 1, branch: 2, general: 3 };

type Group = { id: string; kind: ScopeKind; key: string; label: string; items: PersonalItem[] };

/** Todos by the place they were written, the place that changed last first and General at the end. */
function groupTodos(items: PersonalItem[], sort: Parameters<typeof sortItems>[1]): Group[] {
  const groups = new Map<string, Group & { touched: number }>();
  for (const item of items) {
    const kind = item.scopeKind as ScopeKind;
    const id = scopeId({ kind, key: item.scopeKey });
    const group = groups.get(id) ?? {
      id,
      kind,
      key: item.scopeKey,
      label: item.scopeLabel,
      items: [],
      touched: 0
    };
    group.items.push(item);
    group.touched = Math.max(group.touched, item.updatedAt ?? 0);
    if (!group.label && item.scopeLabel) group.label = item.scopeLabel;
    groups.set(id, group);
  }
  return [...groups.values()]
    .sort(
      (a, b) =>
        Number(a.kind === 'general') - Number(b.kind === 'general') ||
        b.touched - a.touched ||
        KIND_ORDER[a.kind] - KIND_ORDER[b.kind]
    )
    .map((group) => ({ ...group, items: sortItems(group.items, sort) }));
}

function TodosPage() {
  const { data: todos = [], isPending } = usePersonalTodos(true);
  const [filter, setFilter] = useState<TodoFilter>('open');
  const [sort] = useSetting('personalSort');
  const { jump, canJump } = usePersonalJump();

  const counts = useMemo(
    () => ({
      open: todos.filter((item) => matchesFilter(item, 'open')).length,
      due: todos.filter((item) => matchesFilter(item, 'due')).length,
      done: todos.filter((item) => matchesFilter(item, 'done')).length
    }),
    [todos]
  );
  const visible = useMemo(
    () => todos.filter((item) => matchesFilter(item, filter)),
    [todos, filter]
  );
  const groups = useMemo(() => groupTodos(visible, sort), [visible, sort]);
  // The add line can keep a todo on any place that already has one, or on General.
  const places = useMemo<ScopeRef[]>(() => {
    const seen = new Map<string, ScopeRef>();
    for (const item of todos) {
      if (item.scopeKind === 'general') continue;
      const kind = item.scopeKind as ScopeKind;
      seen.set(scopeId({ kind, key: item.scopeKey }), {
        kind,
        key: item.scopeKey,
        relation: 'linked'
      });
    }
    return [...seen.values()].slice(0, 12);
  }, [todos]);
  const context = useMemo(() => ({ refs: places, label: '', general: true }), [places]);

  const copyAll = async () => {
    try {
      await navigator.clipboard.writeText(await commands.personalExport());
      toast(copy.exported);
    } catch (error) {
      toast(describeError(error), { tone: 'error' });
    }
  };

  const empty =
    filter === 'open'
      ? [copy.emptyOpen, copy.emptyOpenHint]
      : filter === 'due'
        ? [copy.emptyDue, copy.emptyDueHint]
        : [copy.emptyDone, copy.emptyDoneHint];

  return (
    <div className='flex min-h-0 flex-1 flex-col overflow-y-auto'>
      <div className='mx-auto flex w-full max-w-[760px] flex-col gap-5 px-8 pt-8 pb-16'>
        <header className='flex items-end gap-3'>
          <div className='min-w-0 flex-1'>
            <h1 className='text-[22px] leading-8 font-semibold tracking-[-0.015em]'>
              {copy.title}
            </h1>
            <p className='text-[13px] text-foreground-subtle'>{copy.description}</p>
          </div>
          <Button variant='ghost' size='sm' onClick={() => void copyAll()}>
            {copy.export}
          </Button>
        </header>
        <TodoAdder context={context} placeholder={copy.addPlaceholder} />
        <div className='flex items-center gap-3'>
          <Segmented<TodoFilter>
            value={filter}
            onChange={setFilter}
            options={[
              {
                value: 'open',
                label: copy.filters.open,
                badge: (
                  <span className='ml-1 text-foreground-subtle tabular-nums'>{counts.open}</span>
                )
              },
              {
                value: 'due',
                label: copy.filters.due,
                badge: (
                  <span className='ml-1 text-foreground-subtle tabular-nums'>{counts.due}</span>
                )
              },
              { value: 'done', label: copy.filters.done }
            ]}
          />
          <span className='flex-1' />
          <span className='text-xs text-foreground-subtle'>{copy.count(counts.open)}</span>
        </div>
        {!isPending && groups.length === 0 && (
          <div className='flex flex-col items-center gap-2 rounded-[14px] px-6 py-14 text-center ring-1 ring-line-subtle'>
            <span className='grid size-9 place-items-center rounded-full bg-surface-2 text-foreground-subtle'>
              <FaCheck size={13} />
            </span>
            <p className='text-[14px] font-medium'>{empty[0]}</p>
            <p className='max-w-sm text-[13px] text-foreground-subtle'>{empty[1]}</p>
          </div>
        )}
        <div className='flex flex-col gap-4'>
          {groups.map((group) => {
            const scope = { kind: group.kind, key: group.key };
            const sample = group.items[0];
            const reachable = canJump(sample);
            return (
              <section
                key={group.id}
                className='overflow-hidden rounded-[14px] bg-surface-1 ring-1 ring-line'
              >
                <div className='flex h-10 items-center gap-2 px-3.5 edge-b'>
                  {group.kind === 'general' ? (
                    <h2 className='text-[13px] font-semibold'>{copy.generalGroup}</h2>
                  ) : (
                    <>
                      <ScopeChip scope={scope} />
                      <h2 className='min-w-0 flex-1 truncate text-[13px] font-semibold'>
                        <Private kind={group.kind === 'branch' ? 'branch' : 'title'}>
                          {group.label.replace(/^\S+\s*/, '') || scopeLabel(scope)}
                        </Private>
                      </h2>
                    </>
                  )}
                  <span className='flex-1' />
                  <span className='text-xs text-foreground-subtle tabular-nums'>
                    {group.items.length}
                  </span>
                  {group.kind !== 'general' && (
                    <button
                      type='button'
                      disabled={!reachable}
                      data-tip={reachable ? copy.goTo : copy.noJump}
                      aria-label={copy.goTo}
                      onClick={() => jump(sample)}
                      className='grid size-6 place-items-center rounded-md text-foreground-subtle transition-colors outline-none hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-40 disabled:hover:bg-transparent'
                    >
                      <FaExternalLinkAlt size={10} />
                    </button>
                  )}
                </div>
                <div className='px-2 py-1.5'>
                  <TodoGroup items={group.items} showScope={false} sortable={sort === 'manual'} />
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
