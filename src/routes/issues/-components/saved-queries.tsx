import { FaTimes } from 'react-icons/fa';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { describeError } from '@/lib/ipc';
import { useSavedQueries } from '@/lib/issues-queries/detail';

import { COPY } from '@/constants';
import type { IssuesView } from '@/constants/settings';

const copy = COPY.issues.queries;

type Chosen = NonNullable<IssuesView['savedQuery']>;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  instanceIds: number[];
  /** Only the queries of this project, when the list is filtered to one. */
  project: string | null;
  onChoose: (query: Chosen) => void;
};

/** The queries saved on the host, by folder. Choosing one shows its issues in the list. */
export function SavedQueriesDialog({ open, onOpenChange, instanceIds, project, onChoose }: Props) {
  const { queries, pending, error } = useSavedQueries(instanceIds, project, open);
  const folders = new Map<string, typeof queries>();
  for (const query of queries) {
    const key = `${query.instanceId}\n${query.project}\n${query.folder}`;
    folders.set(key, [...(folders.get(key) ?? []), query]);
  }
  const note = pending ? copy.loading : error ? describeError(error) : copy.none;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='gap-3 sm:max-w-lg'>
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
        </DialogHeader>
        <Command>
          <CommandInput placeholder={copy.search} />
          <CommandList className='h-80 max-h-none'>
            <CommandEmpty>{note}</CommandEmpty>
            {[...folders].map(([key, items]) => (
              <CommandGroup key={key} heading={`${items[0].project}/${items[0].folder}`}>
                {items.map((query) => (
                  <CommandItem
                    key={query.id}
                    value={`${query.name} ${key} ${query.id}`}
                    onSelect={() => {
                      const { instanceId, id, name } = query;
                      onChoose({ instanceId, project: query.project, id, name });
                      onOpenChange(false);
                    }}
                  >
                    <span className='truncate'>{query.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}

/** The saved query the list shows, where the scopes are otherwise, with a button to leave it. */
export function QueryChip({ name, onClear }: { name: string; onClear: () => void }) {
  return (
    <span className='inline-flex h-8 max-w-72 items-center gap-1 rounded-[10px] bg-control pr-1 pl-3 text-[13.5px] ring-1 ring-line'>
      <span className='truncate'>{name}</span>
      <button
        type='button'
        aria-label={copy.close}
        data-tip={copy.close}
        onClick={onClear}
        className='grid size-6 shrink-0 place-items-center rounded-md text-foreground-subtle transition-colors outline-none hover:bg-white/8 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60'
      >
        <FaTimes size={10} />
      </button>
    </span>
  );
}
