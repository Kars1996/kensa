import { useState } from 'react';

import { FaBookmark, FaChevronDown, FaLayerGroup, FaSlidersH, FaTimes } from 'react-icons/fa';

import { Kbd } from '@/components/global/kbd';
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
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { DISPLAY_KEYS, useIssueDisplay } from '@/lib/issues-display';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';
import { DEFAULT_ISSUES_VIEW, type IssuesView, type SavedIssuesView } from '@/constants/settings';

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

/** How the list groups its rows: none, by status, or nested under parents. It does not touch the board. */
export function GroupingMenu({
  value,
  onChange,
  onExpandAll,
  onCollapseAll
}: {
  value: 'flat' | 'status' | 'tree';
  onChange: (value: 'flat' | 'status' | 'tree') => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
}) {
  const copy = COPY.issues.tree;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={copy.grouping}
        className='inline-flex h-8 items-center gap-2 rounded-[10px] bg-[#1A1A19] px-2.5 text-[13.5px] text-foreground-muted shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_7%,transparent)] transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 data-popup-open:text-foreground'
      >
        <FaLayerGroup size={11} className='text-foreground-subtle' />
        <span className='max-w-32 truncate'>{copy[value]}</span>
        <FaChevronDown size={9} className='text-foreground-subtle' />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-52'>
        <DropdownMenuLabel>{copy.grouping}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => onChange(next as 'flat' | 'status' | 'tree')}
        >
          <DropdownMenuRadioItem value='flat' closeOnClick>
            {copy.flat}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value='status' closeOnClick>
            {copy.status}
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value='tree' closeOnClick>
            {copy.tree}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        {value === 'tree' && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onExpandAll} className='justify-between'>
              {copy.expandAll}
              <Kbd tone='soft'>*</Kbd>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onCollapseAll}>{copy.collapseAll}</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const sameView = (a: IssuesView, b: IssuesView) => JSON.stringify(a) === JSON.stringify(b);

/** Saved views: pick one to apply it, or save what the list shows now under a name. */
export function ViewsMenu({
  view,
  saved,
  onApply,
  onSave,
  onDelete,
  onShowQueries,
  onShowDeleted
}: {
  view: IssuesView;
  saved: SavedIssuesView[];
  onApply: (view: IssuesView) => void;
  onSave: (name: string) => void;
  onDelete: (id: string) => void;
  onShowQueries: () => void;
  onShowDeleted: () => void;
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
          <DropdownMenuItem onClick={onShowQueries}>{COPY.issues.queries.open}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setNaming(true)}>{copy.save}</DropdownMenuItem>
          <DropdownMenuItem onClick={() => onApply(DEFAULT_ISSUES_VIEW)}>
            {copy.reset}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onShowDeleted}>
            {COPY.issues.display.recentlyDeleted}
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

/** Which properties issues show on rows and cards, like Linear's display options. */
export function DisplayMenu({
  unresolved,
  loading,
  onLoad,
  onShowDeleted
}: {
  /** Rows whose pull request state is not known yet. */
  unresolved: number;
  loading: boolean;
  onLoad: () => void;
  onShowDeleted: () => void;
}) {
  const copy = COPY.issues.display;
  const { shows, set, reset } = useIssueDisplay();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={copy.button}
        className='inline-flex h-8 items-center gap-2 rounded-[10px] bg-control px-2.5 text-[13.5px] text-foreground-muted ring-1 ring-line transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 data-popup-open:text-foreground'
      >
        <FaSlidersH size={11} className='text-foreground-subtle' />
        <span>{copy.button}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-56'>
        <DropdownMenuLabel>{copy.title}</DropdownMenuLabel>
        {DISPLAY_KEYS.map((key) => (
          <DropdownMenuCheckboxItem
            key={key}
            checked={shows(key)}
            onCheckedChange={(value) => set(key, value)}
          >
            {copy[key]}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        {unresolved > 0 && shows('pullRequests') && (
          <DropdownMenuItem disabled={loading} onClick={onLoad}>
            {loading ? copy.loadingStatus : copy.loadStatus(unresolved)}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={onShowDeleted}>{copy.recentlyDeleted}</DropdownMenuItem>
        <DropdownMenuItem onClick={reset}>{copy.reset}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
