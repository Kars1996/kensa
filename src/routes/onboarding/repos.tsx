import { useEffect, useState } from 'react';

import { useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { open as openFolderPicker } from '@tauri-apps/plugin-dialog';
import { motion } from 'motion/react';
import { FaCheck, FaPlus, FaTimes } from 'react-icons/fa';

import { hostOf } from '@/lib/hosts';
import { commands, type FoundRepo } from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { isDryRun } from './-components/dry-run';
import { OnboardingStep } from './-components/onboarding-step';

export const Route = createFileRoute('/onboarding/repos')({ component: ReposStep });

const copy = COPY.onboarding.repos;

function ReposStep() {
  const queryClient = useQueryClient();
  const [folders, setFolders] = useState<string[]>([]);
  const [found, setFound] = useState<FoundRepo[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());

  // Look in the usual places first. Adding a folder searches again with the folders chosen.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const list = folders.length > 0 ? folders : await commands.defaultCodeFolders();
      if (cancelled) return;
      if (folders.length === 0) setFolders(list);
      setFound(null);
      const repos = await commands.scanRepos(list);
      if (cancelled) return;
      setFound(repos);
      setPicked(new Set(repos.map((repo) => repo.path)));
    })();
    return () => {
      cancelled = true;
    };
    // The first pass fills `folders`, which would search twice. Only search on a real change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folders.join('|')]);

  const addFolder = async () => {
    const chosen = await openFolderPicker({ directory: true, title: copy.pick });
    if (typeof chosen === 'string' && !folders.includes(chosen)) setFolders([...folders, chosen]);
  };
  const toggle = (path: string) =>
    setPicked((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  return (
    <OnboardingStep
      title={copy.title}
      subtitle={copy.subtitle}
      backTo='/onboarding/github'
      nextTo='/onboarding/preferences'
      skipLabel={copy.skip}
      canContinue
      continueLabel={picked.size > 0 ? copy.add(picked.size) : undefined}
      onContinue={async () => {
        if (isDryRun()) return;
        await Promise.all([...picked].map((path) => commands.addLocalRepo(path).catch(() => null)));
        await queryClient.invalidateQueries({ queryKey: queryKeys.localRepos });
      }}
    >
      <div className='flex flex-wrap items-center gap-1.5'>
        {folders.map((folder) => (
          <span
            key={folder}
            className='inline-flex h-7 items-center gap-1.5 rounded-lg bg-card px-2.5 font-mono text-xs ring-1 ring-white/8'
          >
            {folder}
            <button
              type='button'
              aria-label={copy.remove}
              onClick={() => setFolders(folders.filter((item) => item !== folder))}
              className='text-foreground-subtle hover:text-foreground'
            >
              <FaTimes size={9} />
            </button>
          </span>
        ))}
        <button
          type='button'
          onClick={() => void addFolder()}
          className='inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs text-foreground-muted ring-1 ring-white/8 transition-colors hover:text-foreground'
        >
          <FaPlus size={9} />
          {copy.addFolder}
        </button>
      </div>
      <div className='max-h-[260px] overflow-y-auto rounded-xl bg-card ring-1 ring-white/8'>
        {found === null ? (
          <p className='px-4 py-8 text-center text-[13px] text-foreground-subtle'>
            {copy.searching}
          </p>
        ) : found.length === 0 ? (
          <p className='px-4 py-8 text-center text-[13px] text-foreground-subtle'>{copy.none}</p>
        ) : (
          found.map((repo, index) => (
            <motion.button
              key={repo.path}
              type='button'
              onClick={() => toggle(repo.path)}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(index, 12) * 0.03, duration: 0.3 }}
              className='flex w-full items-center gap-3 border-b border-white/6 px-3.5 py-2.5 text-left transition-colors last:border-b-0 hover:bg-white/3'
            >
              <span
                className={cn(
                  'grid size-4 shrink-0 place-items-center rounded ring-1 ring-white/25 transition-colors',
                  picked.has(repo.path) && 'bg-info text-[#0c0c0b] ring-0'
                )}
              >
                {picked.has(repo.path) && <FaCheck size={8} />}
              </span>
              <span className='min-w-0 flex-1'>
                <span className='block truncate text-[13.5px] font-medium'>{repo.name}</span>
                <span className='block truncate font-mono text-xs text-foreground-subtle'>
                  {repo.path}
                </span>
              </span>
              <span className='font-mono text-[11px] text-foreground-muted'>
                {repo.provider ? hostOf({ kind: repo.provider }).short : copy.local}
              </span>
            </motion.button>
          ))
        )}
      </div>
    </OnboardingStep>
  );
}
