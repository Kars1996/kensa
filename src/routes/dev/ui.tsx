import { useState, type ReactNode } from 'react';

import { createFileRoute, redirect } from '@tanstack/react-router';
import { FaCheck, FaCodeBranch, FaPlus, FaRegClock, FaUser } from 'react-icons/fa';

import { Card } from '@/components/global/card';
import { Checkbox } from '@/components/global/checkbox';
import { FilterChip, FilterToggle } from '@/components/global/filter-chip';
import { PickerPill } from '@/components/global/picker-pill';
import { Segmented } from '@/components/global/segmented';
import { RowCheckbox, SelectionAction, SelectionBar } from '@/components/global/selection-bar';
import { SyncStatus } from '@/components/global/sync-status';
import { Toggle } from '@/components/global/toggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { useRangeSelection } from '@/hooks/use-range-selection';

export const Route = createFileRoute('/dev/ui')({
  // Debug builds only. A release build sends this address back to the inbox.
  beforeLoad: () => {
    if (!import.meta.env.DEV) throw redirect({ to: '/inbox' });
  },
  component: UiPage
});

const VARIANTS = ['default', 'secondary', 'outline', 'ghost', 'destructive', 'link'] as const;
const SIZES = ['xs', 'sm', 'default', 'lg'] as const;

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className='flex flex-col gap-2'>
      <h3 className='text-xs font-medium text-foreground-subtle'>{title}</h3>
      <div className='flex flex-wrap items-center gap-2'>{children}</div>
    </section>
  );
}

const TOKENS = [
  'bg-background',
  'bg-inset',
  'bg-well',
  'bg-card',
  'bg-control',
  'bg-secondary',
  'bg-surface-1',
  'bg-surface-2',
  'bg-surface-3',
  'bg-selected',
  'bg-primary',
  'bg-positive',
  'bg-negative',
  'bg-warning',
  'bg-info',
  'bg-flag',
  'bg-merged'
];

const LINES = ['ring-line-subtle', 'ring-line', 'ring-line-strong', 'ring-selected-line'];

function Specimen() {
  const [now] = useState(() => Date.now());
  const [segment, setSegment] = useState('a');
  const [on, setOn] = useState(true);
  const [tick, setTick] = useState(true);
  const [select, setSelect] = useState('main');
  const [toggled, setToggled] = useState(false);
  const [chips, setChips] = useState<string[]>(['Open']);
  const rows = ['one', 'two', 'three', 'four', 'five', 'six'];
  const range = useRangeSelection(rows);
  const options = [
    { value: 'main', label: 'main', icon: <FaCodeBranch size={11} /> },
    { value: 'develop', label: 'develop', icon: <FaCodeBranch size={11} /> },
    { value: 'release', label: 'release/2.4', icon: <FaCodeBranch size={11} /> }
  ];
  return (
    <div className='flex flex-col gap-6'>
      <Block title='Colour tokens'>
        {TOKENS.map((token) => (
          <span
            key={token}
            className={`${token} grid h-9 w-24 place-items-center rounded-lg text-[10px] text-foreground ring-1 ring-line`}
          >
            {token.replace('bg-', '')}
          </span>
        ))}
        {LINES.map((line) => (
          <span
            key={line}
            className={`${line} grid h-9 w-24 place-items-center rounded-lg text-[10px] ring-1`}
          >
            {line.replace('ring-', '')}
          </span>
        ))}
      </Block>
      {VARIANTS.map((variant) => (
        <Block key={variant} title={`Button · ${variant}`}>
          {SIZES.map((size) => (
            <Button key={size} variant={variant} size={size}>
              {size}
            </Button>
          ))}
          <Button variant={variant}>
            <FaPlus data-icon='inline-start' />
            With icon
          </Button>
          <Button variant={variant} disabled>
            Disabled
          </Button>
          <Button variant={variant} size='icon' aria-label='Icon'>
            <FaPlus />
          </Button>
        </Block>
      ))}
      <Block title='Inputs'>
        <Input placeholder='Text field' className='w-48' />
        <Input defaultValue='With a value' className='w-48' />
        <Input disabled defaultValue='Disabled' className='w-48' />
        <Input aria-invalid defaultValue='Invalid' className='w-48' />
      </Block>
      <Block title='Select, 28 / 32 / 36 and labelled'>
        <SelectField
          size='sm'
          aria-label='Branch'
          label='Branch'
          value={select}
          onValueChange={setSelect}
          options={options}
        />
        <SelectField
          aria-label='Branch'
          label='Branch'
          value={select}
          onValueChange={setSelect}
          options={options}
        />
        <SelectField
          size='lg'
          aria-label='Branch'
          value={select}
          onValueChange={setSelect}
          options={options}
        />
        <SelectField
          aria-label='Branch'
          label='Branch'
          placeholder='Branch'
          value=''
          onValueChange={setSelect}
          options={options}
        />
        <SelectField
          aria-label='Branch'
          disabled
          value={select}
          onValueChange={setSelect}
          options={options}
        />
      </Block>
      <Block title='Picker pills: set, unset, labelled, toggle'>
        <PickerPill label='Status' value='In review' icon={<FaCheck size={11} />} />
        <PickerPill label='Assignee' icon={<FaUser size={11} />} />
        <PickerPill label='Due' value='Friday' icon={<FaRegClock size={11} />} display='labelled' />
        <PickerPill label='Priority' icon={<FaPlus size={10} />} chevron={false} size='sm' />
        <PickerPill label='Big' value='36 px' size='lg' />
        <PickerPill label='Off' value='Disabled' disabled />
      </Block>
      <Block title='Filters'>
        <FilterChip label='Repository' options={['a', 'b']} selected={chips} onChange={setChips} />
        <FilterToggle
          label='Conflicts only'
          active={toggled}
          onToggle={() => setToggled(!toggled)}
        />
        <FilterToggle label='Active' active onToggle={() => undefined} />
      </Block>
      <Block title='Segmented, switch, checkbox'>
        <Segmented
          value={segment}
          onChange={setSegment}
          options={[
            { value: 'a', label: 'Needs you' },
            { value: 'b', label: 'Waiting' },
            { value: 'c', label: 'Snoozed' }
          ]}
        />
        <Toggle checked={on} onChange={setOn} label='Switch' />
        <Toggle checked={false} onChange={() => undefined} label='Switch off' />
        <Checkbox checked={tick} onChange={setTick} label='Checkbox' />
        <Checkbox checked={false} onChange={() => undefined} label='Unchecked' />
      </Block>
      <Block title='Surfaces and chips'>
        <span className='surface-card grid h-12 w-28 place-items-center rounded-[14px] text-xs'>
          card
        </span>
        <span className='surface-well grid h-12 w-28 place-items-center rounded-[14px] text-xs'>
          well
        </span>
        <span className='surface-field grid h-12 w-28 place-items-center rounded-lg text-xs'>
          field
        </span>
        <span className='surface-control grid h-12 w-28 place-items-center rounded-lg text-xs'>
          control
        </span>
        <span className='surface-popup grid h-12 w-28 place-items-center rounded-xl text-xs'>
          popup
        </span>
        <span className='chip'>chip</span>
        <kbd className='kbd-chip'>Ctrl K</kbd>
      </Block>
      <Block title='Card'>
        <Card
          title='A card'
          meta='3'
          className='w-72'
          action={
            <Button size='xs' variant='secondary'>
              Action
            </Button>
          }
        >
          <p className='text-[13px] text-foreground-muted'>Card body text.</p>
        </Card>
      </Block>
      <Block title='Sync status: idle, syncing, failed, offline, never'>
        <SyncStatus at={now - 5 * 60_000} running={false} onRefresh={() => undefined} />
        <SyncStatus at={now - 5 * 60_000} running onRefresh={() => undefined} />
        <SyncStatus at={now} running={false} errors={['HTTP 502']} onRefresh={() => undefined} />
        <SyncStatus at={now} running={false} offline onRefresh={() => undefined} />
        <SyncStatus at={null} running={false} offline={false} onRefresh={() => undefined} />
      </Block>
      <section className='relative flex flex-col gap-2'>
        <h3 className='text-xs font-medium text-foreground-subtle'>
          Selection: click the box, Shift for a range, Ctrl or Cmd to add, Ctrl A, Esc
        </h3>
        <div className='relative flex flex-col gap-px pb-14'>
          {rows.map((row) => (
            <button
              key={row}
              type='button'
              aria-selected={range.isSelected(row)}
              onClick={(event) => range.select(row, event)}
              onMouseDown={(event) => {
                if (event.shiftKey) event.preventDefault();
              }}
              className={`group/row relative flex h-9 items-center rounded-lg pl-9 text-left text-[13px] row-hover ${range.isSelected(row) ? 'bg-selected hover:bg-selected' : ''}`}
            >
              <RowCheckbox
                checked={range.isSelected(row)}
                onToggle={(event) => range.select(row, event, true)}
                className={`absolute left-2.5 ${range.isSelected(row) ? '' : 'opacity-0 group-hover/row:opacity-100'}`}
              />
              {row}
            </button>
          ))}
          <SelectionBar count={range.count} onClear={range.clear}>
            <SelectionAction label='Mark read' icon={<FaCheck size={11} />} onClick={range.clear} />
            <SelectionAction label='Discard' destructive onClick={range.clear} />
          </SelectionBar>
        </div>
      </section>
    </div>
  );
}

/** Every primitive in every state, in this theme and in the light one. Debug builds only. */
function UiPage() {
  return (
    <div className='min-h-0 flex-1 overflow-y-auto'>
      <div className='mx-auto flex max-w-[1100px] flex-col gap-10 px-8 py-8'>
        <header>
          <h1 className='text-[22px] leading-7 font-semibold tracking-tight'>UI primitives</h1>
          <p className='mt-1 text-[13px] text-foreground-muted'>
            The app theme first, then the light theme forced on a copy.
          </p>
        </header>
        <Specimen />
        <div
          data-theme='light'
          className='flex flex-col gap-3 rounded-2xl bg-background p-6 text-foreground'
        >
          <h2 className='text-[15px] font-semibold'>Light</h2>
          <Specimen />
        </div>
      </div>
    </div>
  );
}
