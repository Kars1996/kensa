import { type ReactNode } from 'react';

import type { HostInfo } from '@/lib/hosts';
import { type MergeRequestDetail, type Person } from '@/lib/ipc';

import { type Pickable } from '../-lib/use-review-people';

export const ICON_BUTTON =
  'hidden size-5 place-items-center rounded text-foreground-subtle hover:bg-surface-3 hover:text-foreground group-hover/person:grid focus-visible:grid';

export const ADD_BUTTON =
  'grid size-6 place-items-center rounded-md text-foreground-subtle transition-colors outline-none hover:bg-surface-3 hover:text-foreground';

/** One row of the details card: a small title with an add button, then the content or an empty line. */
export function Section({
  title,
  action,
  empty,
  children
}: {
  title: string;
  action?: ReactNode;
  /** The line shown when there is nothing yet. Leave it out when children are always there. */
  empty?: string | false;
  children?: ReactNode;
}) {
  return (
    <div className='px-4 py-3 not-first:edge-t'>
      <div className='mb-1.5 flex h-6 items-center'>
        <h3 className='flex-1 text-xs font-medium text-foreground-subtle'>{title}</h3>
        {action}
      </div>
      {empty ? <p className='text-[13px] text-foreground-subtle'>{empty}</p> : children}
    </div>
  );
}

export type PanelProps = {
  detail: MergeRequestDetail;
  host: HostInfo;
  instanceId: number;
  projectId: number;
  iid: number;
};

export function asPickable(person: Person): Pickable {
  return { id: String(person.id), name: person.name, username: person.username };
}
