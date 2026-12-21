import { useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { Checkbox } from '@/components/global/checkbox';
import { Private } from '@/components/global/private';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { commands, type BranchDeleteResult } from '@/lib/ipc';
import { queryKeys } from '@/lib/query-keys';

import { COPY } from '@/constants';

const copy = COPY.localRepo.branches.cleanUp;

type Props = { repoId: number; open: boolean; onClose: () => void };

/** Local branches whose remote branch is gone, with a delete for the ones the user ticks. */
export function GoneBranchesDialog({ repoId, open, onClose }: Props) {
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<string[]>([]);
  const [refused, setRefused] = useState<BranchDeleteResult[]>([]);
  const { data: gone = [] } = useQuery({
    queryKey: [...queryKeys.repo(repoId), 'gone-branches'],
    queryFn: () => commands.listGoneBranches(repoId),
    enabled: open,
    staleTime: 0
  });
  const remove = useMutation({
    mutationFn: ({ names, force }: { names: string[]; force: boolean }) =>
      commands.deleteLocalBranches(repoId, names, force),
    onSuccess: (results) => {
      setRefused(results.filter((result) => !result.deleted));
      setPicked([]);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.repo(repoId) })
  });
  const choices = gone.filter((branch) => !branch.current);
  const forceable = refused.filter((result) => result.needsForce);
  const failures = refused.filter((result) => !result.needsForce);

  function close() {
    setPicked([]);
    setRefused([]);
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !next && close()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        {gone.length === 0 ? (
          <p className='text-[13px] text-foreground-subtle'>{copy.empty}</p>
        ) : (
          <div className='flex max-h-64 flex-col gap-2 overflow-y-auto'>
            <Checkbox
              checked={choices.length > 0 && picked.length === choices.length}
              onChange={(all) => setPicked(all ? choices.map((branch) => branch.name) : [])}
              label={copy.selectAll}
            />
            {gone.map((branch) => (
              <div key={branch.name} className='flex items-center gap-2'>
                <Checkbox
                  checked={picked.includes(branch.name)}
                  onChange={(on) =>
                    setPicked((now) =>
                      on ? [...now, branch.name] : now.filter((name) => name !== branch.name)
                    )
                  }
                  label={branch.name}
                  className={branch.current ? 'pointer-events-none opacity-50' : undefined}
                />
                {branch.current && (
                  <span className='text-xs text-foreground-subtle'>{copy.current}</span>
                )}
                <span className='min-w-0 flex-1 truncate text-right font-mono text-xs text-foreground-subtle'>
                  <Private kind='branch'>{branch.upstream}</Private>
                </span>
              </div>
            ))}
          </div>
        )}
        {forceable.length > 0 && (
          <p className='text-xs text-warning'>
            {copy.refused(forceable.length)} {forceable.map((result) => result.name).join(', ')}
          </p>
        )}
        {failures.map((result) => (
          <p key={result.name} className='text-xs text-negative'>
            {copy.failed(result.name, result.error ?? '')}
          </p>
        ))}
        <DialogFooter>
          <Button variant='ghost' onClick={close}>
            {copy.close}
          </Button>
          {forceable.length > 0 && (
            <Button
              variant='destructive'
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate({ names: forceable.map((result) => result.name), force: true })
              }
            >
              {copy.force}
            </Button>
          )}
          <Button
            disabled={picked.length === 0 || remove.isPending}
            onClick={() => remove.mutate({ names: picked, force: false })}
          >
            {copy.delete(picked.length)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
