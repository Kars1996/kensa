import { useState } from 'react';

import { FaBookmark, FaChevronDown, FaTimes } from 'react-icons/fa';

import { FilterChip } from '@/components/global/filter-chip';
import { Segmented } from '@/components/global/segmented';
import { Toggle } from '@/components/global/toggle';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import type { Issue } from '@/lib/bindings.gen';
import { distinct, UNASSIGNED, viewIsFiltered } from '@/lib/issues-model';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';
import { DEFAULT_ISSUES_VIEW, type IssuesView, type SavedIssuesView } from '@/constants/settings';

type Option = { value: string; label: string };

/** The shared filter list wants words. This one keeps the ids (or numbers) and shows the words. */
function MappedChip({
  label,
  options,
  selected,
  onChange
}: {
  label: string;
  options: Option[];
  selected: string[];
  onChange: (values: string[]) => void;
}) {
  const byLabel = new Map(options.map((option) => [option.label, option.value]));
  const byValue = new Map(options.map((option) => [option.value, option.label]));
  return (
    <FilterChip
      label={label}
      options={options.map((option) => option.label)}
      selected={selected.flatMap((value) => byValue.get(value) ?? [])}
      onChange={(labels) => onChange(labels.flatMap((name) => byLabel.get(name) ?? []))}
    />
  );
}

/** The five chips. Their choices come from the issues in this scope, so none is ever empty. */
export function IssueFilters({
  view,
  issues,
  onChange
}: {
  view: IssuesView;
  issues: Issue[];
  onChange: (view: IssuesView) => void;
}) {
  const copy = COPY.issues.filters;
  const set = <K extends keyof IssuesView>(key: K, value: IssuesView[K]) =>
    onChange({ ...view, [key]: value });
  const people = new Map<string, string>();
  for (const issue of issues) {
    if (issue.assignee) people.set(issue.assignee.id, issue.assignee.name);
  }
  const labels = distinct(issues.flatMap((issue) => issue.labels.map((label) => label.name)));
  const states = distinct(issues.map((issue) => issue.state));
  const projects = distinct(issues.map((issue) => issue.project));
  return (
    <>
      <MappedChip
        label={copy.status}
        options={states.map((value) => ({ value, label: value }))}
        selected={view.status}
        onChange={(values) => set('status', values)}
      />
      <MappedChip
        label={copy.priority}
        options={[1, 2, 3, 4, 0].map((value) => ({
          value: String(value),
          label: COPY.issues.priorities[value]
        }))}
        selected={view.priority.map(String)}
        onChange={(values) => set('priority', values.map(Number))}
      />
      <MappedChip
        label={copy.assignee}
        options={[
          { value: UNASSIGNED, label: copy.unassigned },
          ...[...people].map(([value, label]) => ({ value, label }))
        ]}
        selected={view.assignee}
        onChange={(values) => set('assignee', values)}
      />
      <MappedChip
        label={copy.label}
        options={labels.map((value) => ({ value, label: value }))}
        selected={view.labels}
        onChange={(values) => set('labels', values)}
      />
      {projects.length > 1 && (
        <MappedChip
          label={copy.project}
          options={projects.map((value) => ({ value, label: value }))}
          selected={view.projects}
          onChange={(values) => set('projects', values)}
        />
      )}
      {viewIsFiltered(view) && (
        <button
          type='button'
          onClick={() =>
            onChange({ ...DEFAULT_ISSUES_VIEW, scope: view.scope, showClosed: view.showClosed })
          }
          className='inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2 text-[13px] text-foreground-subtle transition-colors hover:text-foreground'
        >
          <FaTimes size={10} />
          {COPY.issues.states.clearFilters}
        </button>
      )}
    </>
  );
}

export function ScopeSwitch({
  value,
  onChange
}: {
  value: IssuesView['scope'];
  onChange: (scope: IssuesView['scope']) => void;
}) {
  const scopes = COPY.issues.scopes;
  return (
    <Segmented
      value={value}
      onChange={onChange}
      options={(Object.keys(scopes) as Array<keyof typeof scopes>).map((scope) => ({
        value: scope,
        label: scopes[scope]
      }))}
    />
  );
}

export function ClosedToggle({
  checked,
  onChange
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className='inline-flex cursor-pointer items-center gap-2 text-[13px] text-foreground-muted'>
      <Toggle checked={checked} onChange={onChange} label={COPY.issues.showClosed} />
      {COPY.issues.showClosed}
    </label>
  );
}

/** List or board. The choice is saved, so the screen opens the way it was left. */
export function ViewSwitch({
  value,
  shortcut,
  onChange
}: {
  value: 'list' | 'board';
  /** The key that flips the switch, shown in the tooltip. */
  shortcut: string;
  onChange: (value: 'list' | 'board') => void;
}) {
  return (
    <Segmented
      value={value}
      onChange={onChange}
      options={[
        {
          value: 'list',
          label: COPY.issues.view.list,
          title: `${COPY.issues.view.list}  ${shortcut}`
        },
        {
          value: 'board',
          label: COPY.issues.view.board,
          title: `${COPY.issues.view.board}  ${shortcut}`
        }
      ]}
    />
  );
}

const sameView = (a: IssuesView, b: IssuesView) => JSON.stringify(a) === JSON.stringify(b);

/** Saved views: pick one to apply it, or save what the list shows now under a name. */
export function ViewsMenu({
  view,
  saved,
  onApply,
  onSave,
  onDelete
}: {
  view: IssuesView;
  saved: SavedIssuesView[];
  onApply: (view: IssuesView) => void;
  onSave: (name: string) => void;
  onDelete: (id: string) => void;
}) {
  const copy = COPY.issues.views;
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const active = saved.find((item) => sameView(item.view, view));
  const save = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    onSave(trimmed);
    setName('');
    setNaming(false);
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={copy.menu}
          className={cn(
            'inline-flex h-8 items-center gap-2 rounded-[10px] bg-[#1A1A19] pr-2.5 pl-2.5 text-[13.5px] text-foreground-muted shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_7%,transparent)] transition-colors outline-none hover:text-foreground data-popup-open:text-foreground',
            active && 'text-foreground'
          )}
        >
          <FaBookmark size={11} className='text-foreground-subtle' />
          <span className='max-w-32 truncate'>{active?.name ?? copy.menu}</span>
          <FaChevronDown size={9} className='text-foreground-subtle' />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='w-60'>
          <DropdownMenuLabel>{copy.saved}</DropdownMenuLabel>
          {saved.length === 0 && (
            <p className='px-1.5 py-1.5 text-[13px] text-foreground-subtle'>{copy.none}</p>
          )}
          {saved.map((item) => (
            <DropdownMenuItem
              key={item.id}
              onClick={() => onApply(item.view)}
              className='group/view justify-between'
            >
              <span className='truncate'>{item.name}</span>
              <button
                type='button'
                aria-label={copy.delete}
                data-tip={copy.delete}
                onClick={(event) => {
                  event.stopPropagation();
                  onDelete(item.id);
                }}
                className='grid size-5 place-items-center rounded text-foreground-subtle opacity-0 group-hover/view:opacity-100 hover:bg-white/10 hover:text-foreground'
              >
                <FaTimes size={9} />
              </button>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setNaming(true)}>{copy.save}</DropdownMenuItem>
          <DropdownMenuItem onClick={() => onApply(DEFAULT_ISSUES_VIEW)}>
            {copy.reset}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={naming} onOpenChange={setNaming}>
        <DialogContent className='sm:max-w-sm'>
          <DialogHeader>
            <DialogTitle>{copy.save}</DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            aria-label={copy.name}
            value={name}
            placeholder={copy.namePlaceholder}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && save()}
          />
          <DialogFooter>
            <Button variant='ghost' onClick={() => setNaming(false)}>
              {COPY.issues.create.cancel}
            </Button>
            <Button disabled={!name.trim()} onClick={save}>
              {copy.create}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
