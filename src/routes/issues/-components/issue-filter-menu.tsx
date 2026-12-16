import { useMemo, useState, type ReactNode } from 'react';

import {
  FaFilter,
  FaFolder,
  FaRegCalendarAlt,
  FaRegClock,
  FaRegUser,
  FaShapes,
  FaTag,
  FaTimes
} from 'react-icons/fa';
import { FaCodePullRequest } from 'react-icons/fa6';

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import type { Issue } from '@/lib/bindings.gen';
import { viewIsFiltered } from '@/lib/issues-model';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';
import { DEFAULT_ISSUES_VIEW, type IssuesView } from '@/constants/settings';

import {
  activeFields,
  FILTER_FIELDS,
  filterOptions,
  isExcluded,
  operatorLabel,
  toggleValue,
  valueLabel,
  valuesOf,
  withExcluded,
  withValues,
  type FilterField,
  type FilterOption
} from '../-lib/issues-filter';
import { PersonAvatar } from './issue-chips';
import { KindIcon, PriorityIcon, StatusIcon } from './issue-icons';

const FIELD_ICONS: Record<FilterField | 'updated', ReactNode> = {
  status: <StatusIcon category='started' />,
  assignee: <FaRegUser size={12} />,
  priority: <PriorityIcon priority={2} />,
  labels: <FaTag size={11} />,
  projects: <FaFolder size={12} />,
  kinds: <FaShapes size={12} />,
  iterations: <FaRegCalendarAlt size={12} />,
  requests: <FaCodePullRequest size={12} />,
  updated: <FaRegClock size={12} />
};

const UPDATED_CHOICES = ['any', '1d', '7d', '30d', '90d'] as const;

const TRIGGER =
  'inline-flex h-8 items-center gap-2 rounded-[10px] bg-[#1A1A19] px-2.5 text-[13.5px] text-foreground-muted shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_7%,transparent)] transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 data-popup-open:text-foreground';

/** The little picture of a choice: a person, a priority, a kind. Other fields have none. */
function OptionIcon({ field, option }: { field: FilterField; option: FilterOption }) {
  if (field === 'assignee') {
    return <PersonAvatar person={option.person ?? null} instanceId={0} size={16} />;
  }
  if (field === 'priority') return <PriorityIcon priority={Number(option.value)} />;
  if (field === 'kinds') return <KindIcon kind={option.value} />;
  return null;
}

function UpdatedItems({
  value,
  onChange
}: {
  value: IssuesView['updated'];
  onChange: (value: IssuesView['updated']) => void;
}) {
  return (
    <DropdownMenuRadioGroup
      value={value}
      onValueChange={(next) => onChange(next as IssuesView['updated'])}
    >
      {UPDATED_CHOICES.map((choice) => (
        <DropdownMenuRadioItem key={choice} value={choice}>
          {COPY.issues.filterMenu.updated[choice]}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
}

function ValueItems({
  field,
  options,
  view,
  onChange
}: {
  field: FilterField;
  options: FilterOption[];
  view: IssuesView;
  onChange: (view: IssuesView) => void;
}) {
  const chosen = valuesOf(view, field);
  if (options.length === 0) {
    return (
      <p className='px-2 py-1.5 text-[13px] text-foreground-subtle'>
        {COPY.issues.filterMenu.none}
      </p>
    );
  }
  return (
    <>
      {options.map((option) => (
        <DropdownMenuCheckboxItem
          key={option.value}
          checked={chosen.includes(option.value)}
          onCheckedChange={() => onChange(toggleValue(view, field, option.value))}
        >
          <OptionIcon field={field} option={option} />
          <span className='truncate'>{option.label}</span>
        </DropdownMenuCheckboxItem>
      ))}
    </>
  );
}

/**
 * One "Filter" button, as in Linear. It opens a menu with a search box and a list of fields, each
 * with its own submenu of values. Typing in the box looks through the fields and the values at once.
 */
export function FilterMenu({
  view,
  issues,
  open,
  onOpenChange,
  onChange
}: {
  view: IssuesView;
  issues: Issue[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (view: IssuesView) => void;
}) {
  const copy = COPY.issues.filterMenu;
  const [query, setQuery] = useState('');
  const words = query.trim().toLowerCase();
  const fields = useMemo(
    () => FILTER_FIELDS.map((field) => ({ field, options: filterOptions(issues, field) })),
    [issues]
  );
  const shownFields = fields.filter(
    ({ field }) => words === '' || copy.fields[field].toLowerCase().includes(words)
  );
  // Typing a value ("bug") finds it under its field, so nobody has to open each submenu to look.
  const hits =
    words === ''
      ? []
      : fields.flatMap(({ field, options }) =>
          options
            .filter((option) => option.label.toLowerCase().includes(words))
            .map((option) => ({ field, option }))
        );
  const count = activeFields(view).length + (view.updated !== 'any' ? 1 : 0);
  const showUpdated = words === '' || copy.fields.updated.toLowerCase().includes(words);
  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setQuery('');
      }}
    >
      <DropdownMenuTrigger
        aria-label={copy.button}
        className={cn(TRIGGER, count > 0 && 'text-foreground')}
      >
        <FaFilter size={11} className='text-foreground-subtle' />
        {copy.button}
        {count > 0 && (
          <span className='rounded bg-surface-3 px-1.5 text-xs text-foreground-muted tabular-nums'>
            {count}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align='start' className='w-60 min-w-60'>
        <div className='p-0.5 pb-1'>
          <input
            autoFocus
            value={query}
            aria-label={copy.add}
            placeholder={copy.add}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              // Typing is for the box. Only the arrows hand the focus to the list.
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                const list = event.currentTarget.closest('[role=menu]');
                list?.querySelector<HTMLElement>('[role^=menuitem]')?.focus();
                return;
              }
              if (event.key !== 'Escape') event.stopPropagation();
            }}
            className='h-8 w-full rounded-md bg-transparent px-2 text-[13px] outline-none placeholder:text-foreground-subtle'
          />
        </div>
        <DropdownMenuSeparator />
        {shownFields.map(({ field, options }) => (
          <DropdownMenuSub key={field}>
            <DropdownMenuSubTrigger className='gap-2.5'>
              <span className='grid size-4 place-items-center text-foreground-subtle'>
                {FIELD_ICONS[field]}
              </span>
              {copy.fields[field]}
              {valuesOf(view, field).length > 0 && (
                <span className='rounded bg-surface-3 px-1.5 text-xs text-foreground-muted tabular-nums'>
                  {valuesOf(view, field).length}
                </span>
              )}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className='max-h-80 w-56'>
              <ValueItems field={field} options={options} view={view} onChange={onChange} />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ))}
        {showUpdated && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className='gap-2.5'>
              <span className='grid size-4 place-items-center text-foreground-subtle'>
                {FIELD_ICONS.updated}
              </span>
              {copy.fields.updated}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className='w-44'>
              <UpdatedItems
                value={view.updated}
                onChange={(updated) => onChange({ ...view, updated })}
              />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        {hits.length > 0 && <DropdownMenuSeparator />}
        {hits.slice(0, 20).map(({ field, option }) => (
          <DropdownMenuCheckboxItem
            key={`${field}:${option.value}`}
            checked={valuesOf(view, field).includes(option.value)}
            onCheckedChange={() => onChange(toggleValue(view, field, option.value))}
          >
            <OptionIcon field={field} option={option} />
            <span className='truncate'>{option.label}</span>
            <span className='ml-auto pr-1 text-xs text-foreground-subtle'>
              {copy.fields[field]}
            </span>
          </DropdownMenuCheckboxItem>
        ))}
        {shownFields.length === 0 && !showUpdated && hits.length === 0 && (
          <p className='px-2 py-1.5 text-[13px] text-foreground-subtle'>{copy.none}</p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const CHIP =
  'inline-flex h-8 items-center rounded-[10px] bg-[#1A1A19] text-[13px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_7%,transparent)]';
const CHIP_PART =
  'inline-flex h-full items-center gap-1.5 px-2 outline-none transition-colors hover:bg-white/6 focus-visible:bg-white/6 data-popup-open:bg-white/8';
const CHIP_NAME =
  'inline-flex h-full items-center gap-1.5 rounded-l-[10px] pr-1 pl-2.5 text-foreground-muted';
const CHIP_REMOVE = cn(
  CHIP_PART,
  'rounded-r-[10px] px-2 text-foreground-subtle hover:text-foreground'
);

/** One active filter: the field, an operator that can be turned around, the values, and a cross. */
function FilterChipFor({
  field,
  view,
  issues,
  onChange
}: {
  field: FilterField;
  view: IssuesView;
  issues: Issue[];
  onChange: (view: IssuesView) => void;
}) {
  const copy = COPY.issues.filterMenu;
  const chosen = valuesOf(view, field);
  const options = useMemo(() => filterOptions(issues, field), [issues, field]);
  const excluded = isExcluded(view, field);
  const name = copy.fields[field];
  const operators = copy.operators;
  return (
    <span className={CHIP}>
      <span className={CHIP_NAME}>
        <span className='grid size-4 place-items-center text-foreground-subtle'>
          {FIELD_ICONS[field]}
        </span>
        {name}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={copy.change(name)}
          className={cn(CHIP_PART, 'text-foreground-subtle hover:text-foreground')}
        >
          {operatorLabel(chosen.length, excluded)}
        </DropdownMenuTrigger>
        <DropdownMenuContent align='start' className='w-36 min-w-36'>
          <DropdownMenuRadioGroup
            value={excluded ? 'not' : 'is'}
            onValueChange={(next) => onChange(withExcluded(view, field, next === 'not'))}
          >
            <DropdownMenuRadioItem value='is'>
              {chosen.length > 1 ? operators.anyOf : operators.is}
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value='not'>
              {chosen.length > 1 ? operators.noneOf : operators.isNot}
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={copy.change(name)}
          className={cn(CHIP_PART, 'max-w-56 font-medium')}
        >
          <span className='truncate'>{valueLabel(chosen, options)}</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align='start' className='max-h-80 w-56 min-w-56'>
          <ValueItems field={field} options={options} view={view} onChange={onChange} />
        </DropdownMenuContent>
      </DropdownMenu>
      <button
        type='button'
        aria-label={copy.remove(name)}
        data-tip={copy.remove(name)}
        onClick={() => onChange(withValues(view, field, []))}
        className={CHIP_REMOVE}
      >
        <FaTimes size={10} />
      </button>
    </span>
  );
}

/** The chip of the "Updated" filter. It has no operator to turn around, only a period to choose. */
function UpdatedChip({
  view,
  onChange
}: {
  view: IssuesView;
  onChange: (view: IssuesView) => void;
}) {
  const copy = COPY.issues.filterMenu;
  return (
    <span className={CHIP}>
      <span className={CHIP_NAME}>
        <span className='grid size-4 place-items-center text-foreground-subtle'>
          {FIELD_ICONS.updated}
        </span>
        {copy.fields.updated}
      </span>
      <span className='px-2 text-foreground-subtle'>{copy.within}</span>
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={copy.change(copy.fields.updated)}
          className={cn(CHIP_PART, 'font-medium')}
        >
          {copy.updated[view.updated]}
        </DropdownMenuTrigger>
        <DropdownMenuContent align='start' className='w-44 min-w-44'>
          <UpdatedItems
            value={view.updated}
            onChange={(updated) => onChange({ ...view, updated })}
          />
        </DropdownMenuContent>
      </DropdownMenu>
      <button
        type='button'
        aria-label={copy.remove(copy.fields.updated)}
        data-tip={copy.remove(copy.fields.updated)}
        onClick={() => onChange({ ...view, updated: 'any' })}
        className={CHIP_REMOVE}
      >
        <FaTimes size={10} />
      </button>
    </span>
  );
}

/** The filters that are on, as chips that can be changed or removed, and a way to clear them all. */
export function FilterChips({
  view,
  issues,
  onChange
}: {
  view: IssuesView;
  issues: Issue[];
  onChange: (view: IssuesView) => void;
}) {
  return (
    <>
      {activeFields(view).map((field) => (
        <FilterChipFor key={field} field={field} view={view} issues={issues} onChange={onChange} />
      ))}
      {view.updated !== 'any' && <UpdatedChip view={view} onChange={onChange} />}
      {viewIsFiltered(view) && (
        <button
          type='button'
          onClick={() =>
            onChange({ ...DEFAULT_ISSUES_VIEW, scope: view.scope, showClosed: view.showClosed })
          }
          className='inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2 text-[13px] text-foreground-subtle transition-colors hover:text-foreground'
        >
          <FaTimes size={10} />
          {COPY.issues.filterMenu.clear}
        </button>
      )}
    </>
  );
}
