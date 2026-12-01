import { useState } from 'react';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { useDebounced } from '@/hooks/use-debounced';
import type { Issue } from '@/lib/bindings.gen';
import { issueKey } from '@/lib/issues-model';
import { useIssueSearch } from '@/lib/issues-queries';
import { PersonAvatar } from '@/routes/issues/-components/issue-chips';
import { PriorityIcon, StatusIcon } from '@/routes/issues/-components/issue-icons';

import { COPY } from '@/constants';

const copy = COPY.issues.links;

function Row({ issue, onPick }: { issue: Issue; onPick: (issue: Issue) => void }) {
  return (
    <CommandItem value={issueKey(issue)} onSelect={() => onPick(issue)} className='gap-2.5 py-1.5'>
      <PriorityIcon priority={issue.priority} />
      <span className='w-12 shrink-0 font-mono text-xs text-foreground-subtle'>{issue.key}</span>
      <StatusIcon category={issue.category} />
      <span className='min-w-0 flex-1 truncate'>{issue.title}</span>
      <PersonAvatar person={issue.assignee} instanceId={issue.instanceId} size={18} />
    </CommandItem>
  );
}

/**
 * Find a work item to link. With nothing typed it offers the ones assigned to you and the recent
 * ones. Words search the titles, and a bare number such as `123` or `AB#123` fetches that item.
 */
export function WorkItemPicker({
  instanceId,
  linked,
  onPick
}: {
  instanceId: number;
  /** Ids already linked. They are left out. */
  linked: number[];
  onPick: (issue: Issue) => void;
}) {
  const [query, setQuery] = useState('');
  const text = useDebounced(query);
  const search = useIssueSearch(instanceId, text, true);
  const free = (issues: Issue[]) => issues.filter((issue) => !linked.includes(issue.id));
  const sections: Array<{ heading: string; issues: Issue[] }> = search.searching
    ? [
        {
          heading: copy.results,
          issues: free(search.exact ? [search.exact] : search.found)
        }
      ]
    : (() => {
        const mine = free(search.mine);
        const seen = new Set(mine.map((issue) => issue.id));
        const recent = free(search.recent).filter((issue) => !seen.has(issue.id));
        return [
          { heading: copy.mine, issues: mine },
          { heading: copy.recent, issues: recent }
        ];
      })();
  const empty = sections.every((section) => section.issues.length === 0);
  return (
    <Command shouldFilter={false}>
      <CommandInput value={query} onValueChange={setQuery} placeholder={copy.search} />
      <CommandList>
        {empty && (
          <CommandEmpty>
            {search.pending || query !== text ? copy.loading : copy.empty}
          </CommandEmpty>
        )}
        {sections
          .filter((section) => section.issues.length > 0)
          .map((section) => (
            <CommandGroup key={section.heading} heading={section.heading}>
              {section.issues.map((issue) => (
                <Row key={issueKey(issue)} issue={issue} onPick={onPick} />
              ))}
            </CommandGroup>
          ))}
      </CommandList>
    </Command>
  );
}
