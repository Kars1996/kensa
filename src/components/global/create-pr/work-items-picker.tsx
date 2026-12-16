import { FaPlus, FaTimes } from 'react-icons/fa';

import { WorkItemPicker } from '@/components/global/work-item-picker';
import type { Issue } from '@/lib/bindings.gen';

import { PR_COPY } from '@/constants';

import { PrPillPicker } from './pill-picker';

const copy = PR_COPY.dialog;

/** Azure DevOps work items, linked by the host when the request is created. */
export function WorkItemsPicker({
  instanceId,
  items,
  onChange
}: {
  instanceId: number;
  items: Issue[];
  onChange: (items: Issue[]) => void;
}) {
  return (
    <div className='flex flex-wrap items-center gap-1.5'>
      {items.map((item) => (
        <span
          key={item.id}
          className='inline-flex h-8 max-w-[260px] items-center gap-1.5 rounded-[10px] bg-surface-1 pr-1 pl-2.5 text-[13px] ring-1 ring-line'
        >
          <span className='font-mono text-xs text-foreground-subtle'>{item.key}</span>
          <span className='truncate'>{item.title}</span>
          <button
            type='button'
            aria-label={`Unlink ${item.key}`}
            onClick={() => onChange(items.filter((other) => other.id !== item.id))}
            className='grid size-5 place-items-center rounded text-foreground-subtle hover:bg-surface-3 hover:text-foreground'
          >
            <FaTimes size={9} />
          </button>
        </span>
      ))}
      <PrPillPicker
        label={copy.workItems}
        width='w-96'
        trigger={
          <>
            <FaPlus size={9} />
            {items.length === 0 ? copy.workItems : null}
          </>
        }
      >
        {(close) => (
          <WorkItemPicker
            instanceId={instanceId}
            linked={items.map((item) => item.id)}
            onPick={(issue) => {
              onChange([...items, issue]);
              close();
            }}
          />
        )}
      </PrPillPicker>
    </div>
  );
}
