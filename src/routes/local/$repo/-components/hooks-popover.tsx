import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { FaShieldAlt } from 'react-icons/fa';

import { Segmented } from '@/components/global/segmented';
import { Toggle } from '@/components/global/toggle';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useSetting } from '@/hooks/use-setting';
import type { HookInfo } from '@/lib/bindings.gen';
import { hooksQuery } from '@/lib/queries';

import { COPY } from '@/constants';

const copy = COPY.gitChecks.popover;

const GROUPS: Array<{ title: string; names: string[] }> = [
  { title: copy.beforeCommit, names: ['pre-commit', 'prepare-commit-msg', 'commit-msg'] },
  { title: copy.beforePush, names: ['pre-push'] },
  { title: copy.afterCommit, names: ['post-commit'] }
];

function HookRow({ hook }: { hook: HookInfo }) {
  return (
    <div className='flex flex-col gap-0.5 px-3 py-2'>
      <div className='flex items-baseline gap-2'>
        <span className='font-mono text-[12.5px] font-medium'>{hook.name}</span>
        <span className='text-xs text-foreground-subtle'>{hook.source}</span>
      </div>
      {hook.commands.slice(0, 3).map((command) => (
        <span key={command} className='truncate font-mono text-xs text-foreground-muted'>
          {command}
        </span>
      ))}
      {!hook.executable && <span className='text-xs text-warning'>{copy.notExecutable}</span>}
    </div>
  );
}

/**
 * Which hooks will run when the user commits or pushes, with the commands they run, and the two
 * choices a repo remembers: how the checks panel behaves and whether hooks are skipped.
 */
export function HooksPopover({ repoId }: { repoId: number }) {
  const { data } = useQuery(hooksQuery(repoId));
  const [choices, setChoices] = useSetting('gitRepoChoices');
  const [general] = useSetting('gitChecksPanel');
  const [generalSkip] = useSetting('gitNoVerifyDefault');
  const own = choices[String(repoId)] ?? {};
  const change = (next: { panel?: 'always' | 'failure'; noVerify?: boolean }) =>
    setChoices({ ...choices, [String(repoId)]: { ...own, ...next } });

  const hooks = data?.hooks ?? [];
  const count = hooks.filter((hook) => hook.executable).length;
  const grouped = new Set(GROUPS.flatMap((group) => group.names));
  const others = hooks.filter((hook) => !grouped.has(hook.name));
  const skipping = own.noVerify ?? generalSkip;

  return (
    <Popover>
      <PopoverTrigger
        aria-label={copy.title}
        data-tip={copy.title}
        className='relative grid size-8 shrink-0 place-items-center rounded-lg text-foreground-subtle transition-colors outline-none hover:bg-surface-2 hover:text-foreground aria-expanded:bg-surface-3'
      >
        <FaShieldAlt size={13} className={skipping ? 'text-warning' : undefined} />
        {count > 0 && (
          <span className='absolute -top-0.5 -right-0.5 grid min-w-3.5 place-items-center rounded-full bg-info px-1 text-[9px] leading-[14px] font-semibold text-white'>
            {count}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align='end' side='top' className='w-[360px] p-0'>
        <div className='flex flex-col'>
          <p className='px-3 pt-3 text-[13px] font-semibold'>{copy.title}</p>
          {hooks.length === 0 && (
            <p className='px-3 py-2 text-[13px] text-foreground-muted'>{copy.none}</p>
          )}
          <div className='max-h-72 overflow-y-auto'>
            {GROUPS.map((group) => {
              const rows = hooks.filter((hook) => group.names.includes(hook.name));
              if (rows.length === 0) return null;
              return (
                <div key={group.title} className='pt-2'>
                  <p className='px-3 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
                    {group.title}
                  </p>
                  {rows.map((hook) => (
                    <HookRow key={hook.name} hook={hook} />
                  ))}
                </div>
              );
            })}
            {others.length > 0 && (
              <div className='pt-2'>
                <p className='px-3 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
                  {copy.other}
                </p>
                {others.map((hook) => (
                  <HookRow key={hook.name} hook={hook} />
                ))}
              </div>
            )}
            {data?.lintStaged && (
              <p className='px-3 py-1.5 text-xs text-foreground-muted'>{copy.lintStaged}</p>
            )}
            {data && data.preCommitHooks.length > 0 && (
              <p className='px-3 py-1.5 text-xs text-foreground-muted'>
                {copy.preCommitIds(data.preCommitHooks)}
              </p>
            )}
          </div>
          <div className='mt-1 flex flex-col gap-2.5 border-t border-line px-3 py-3'>
            <div className='flex items-center justify-between gap-3'>
              <span className='text-[13px]'>{copy.panel}</span>
              <Segmented
                value={own.panel ?? general}
                onChange={(value) => change({ panel: value })}
                options={[
                  { value: 'always', label: copy.panelAlways },
                  { value: 'failure', label: copy.panelFailure }
                ]}
              />
            </div>
            <div className='flex items-start justify-between gap-3'>
              <div className='min-w-0'>
                <p className='text-[13px]'>{copy.skipDefault}</p>
                <p className='text-xs leading-4 text-foreground-subtle'>{copy.skipDefaultHint}</p>
              </div>
              <Toggle
                checked={skipping}
                onChange={(value) => change({ noVerify: value })}
                label={copy.skipDefault}
              />
            </div>
            <Link to='/settings/editor' className='text-xs text-info hover:underline'>
              {copy.settings}
            </Link>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
