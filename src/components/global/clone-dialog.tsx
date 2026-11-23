import { useEffect, useState } from 'react';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { open as openFolderPicker } from '@tauri-apps/plugin-dialog';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { useFocus } from '@/hooks/use-focus';
import { useSetting } from '@/hooks/use-setting';
import { commands, describeError, type RemoteRepo } from '@/lib/ipc';
import { instancesQuery } from '@/lib/queries';
import { queryKeys } from '@/lib/query-keys';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

const copy = COPY.clone;

/** Wait a moment after typing, so each key does not start a request. */
function useDebounced(value: string, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Pick a repository from a connected host, or paste an address, and clone it to a folder. */
export function CloneDialog({
  open,
  onOpenChange,
  initialUrl
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** An address to start with, for a project that is known already. */
  initialUrl?: string;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: instances = [] } = useQuery(instancesQuery);
  const [folder, setFolder] = useSetting('cloneDirectory');
  const [hostId, setHostId] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [owner, setOwner] = useState('');
  // What the user typed wins. Until then the address the dialog was opened with is shown.
  const [typedUrl, setUrl] = useState<string | null>(null);
  const url = typedUrl ?? initialUrl ?? '';
  const search = useDebounced(query);
  // The account in focus is the one the list starts on.
  const { focus } = useFocus();
  const host =
    instances.find((instance) => instance.id === hostId) ??
    instances.find((instance) => instance.id === focus) ??
    instances[0] ??
    null;

  // For GitHub, the accounts and organisations the user has repositories in, with how many.
  const { data: owners = [] } = useQuery({
    queryKey: ['remote-owners', host?.id],
    queryFn: () => commands.listRemoteOwners(host?.id ?? 0),
    enabled: open && host !== null,
    staleTime: 60_000
  });
  const { data: repos = [], isFetching } = useQuery({
    queryKey: ['remote-repos', host?.id, search, owner],
    queryFn: () => commands.listRemoteRepos(host?.id ?? 0, search, owner || null),
    enabled: open && host !== null,
    staleTime: 60_000
  });

  const clone = useMutation({
    mutationFn: () => commands.cloneRepo(host?.id ?? null, url.trim(), folder),
    onSuccess: async (repo) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.localRepos });
      onOpenChange(false);
      setUrl('');
      await navigate({ to: '/local/$repo/changes', params: { repo: String(repo.id) } });
    }
  });

  const browse = async () => {
    const picked = await openFolderPicker({ directory: true, title: copy.pickFolder });
    if (typeof picked === 'string') setFolder(picked);
  };

  const submitOnEnter = (event: React.KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    if (clone.isPending || !url.trim() || !folder.trim()) return;
    event.preventDefault();
    clone.mutate();
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) clone.reset();
        onOpenChange(next);
      }}
    >
      <DialogContent showCloseButton={false} className='sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        {instances.length > 0 && (
          <div className='flex gap-2'>
            <SelectField
              aria-label={copy.host}
              className='h-9'
              value={host?.id ?? 0}
              onValueChange={(id) => {
                setHostId(id);
                setOwner('');
              }}
              options={instances.map((instance) => ({
                value: instance.id,
                label:
                  instance.kind === 'github'
                    ? 'GitHub'
                    : instance.baseUrl.replace(/^https?:\/\//, '')
              }))}
            />
            {owners.length > 1 && (
              <SelectField
                aria-label={copy.owner}
                className='h-9'
                value={owner}
                onValueChange={setOwner}
                options={[
                  { value: '', label: copy.allOwners(owners.length) },
                  ...owners.map((item) => ({
                    value: item.name,
                    label: `${item.name} (${item.count})`
                  }))
                ]}
              />
            )}
            <Input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={copy.search}
              className='flex-1'
            />
          </div>
        )}
        {instances.length > 0 && (
          <ul className='max-h-52 overflow-y-auto rounded-lg bg-well ring-1 ring-white/7'>
            {repos.length === 0 && (
              <li className='px-3 py-4 text-center text-xs text-foreground-subtle'>
                {isFetching ? copy.searching : copy.none}
              </li>
            )}
            {repos.map((repo: RemoteRepo) => (
              <li key={repo.httpUrl}>
                <button
                  type='button'
                  onClick={() => setUrl(repo.httpUrl)}
                  className={cn(
                    'flex w-full flex-col px-3 py-2 text-left transition-colors hover:bg-white/4',
                    url === repo.httpUrl && 'bg-white/6'
                  )}
                >
                  <span className='text-[13px]'>{repo.fullName}</span>
                  {repo.description && (
                    <span className='truncate text-xs text-foreground-subtle'>
                      {repo.description}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
        <label className='flex flex-col gap-1.5 text-xs text-foreground-subtle'>
          {copy.address}
          <Input
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder='https://…'
            onKeyDown={submitOnEnter}
            className='font-mono'
          />
        </label>
        <label className='flex flex-col gap-1.5 text-xs text-foreground-subtle'>
          {copy.folder}
          <div className='flex gap-2'>
            <Input
              value={folder}
              onChange={(event) => setFolder(event.target.value)}
              placeholder={copy.folderPlaceholder}
              onKeyDown={submitOnEnter}
              className='flex-1 font-mono'
            />
            <Button type='button' variant='secondary' onClick={() => void browse()}>
              {copy.browse}
            </Button>
          </div>
        </label>
        {clone.error && (
          <p className='rounded-lg bg-negative/10 px-3 py-2 text-[13px] leading-5 break-words text-negative'>
            {describeError(clone.error)}
          </p>
        )}
        <DialogFooter>
          <Button variant='ghost' onClick={() => onOpenChange(false)}>
            {COPY.mr.cancel}
          </Button>
          <Button
            disabled={clone.isPending || !url.trim() || !folder.trim()}
            onClick={() => clone.mutate()}
          >
            {clone.isPending ? copy.cloning : copy.clone}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
