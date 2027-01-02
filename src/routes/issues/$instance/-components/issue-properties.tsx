import type { ReactNode } from 'react';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { Issue, IssueField, IssuePatch } from '@/lib/bindings.gen';
import { formatAgo } from '@/lib/format';
import { type RowChange } from '@/lib/issues-model';
import { toUnixSeconds } from '@/lib/people';
import { useShortcuts } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { LabelPill, PersonAvatar } from '../../-components/issue-chips';
import { PriorityIcon, StatusIcon } from '../../-components/issue-icons';
import { IssuePickerContent, type FieldPickerKind } from '../../-components/issue-picker';
import { EstimateValue, ParentValue } from './issue-estimate-parent';
import { IssueFields } from './issue-fields';
import { PropertyRow as Row } from './property-row';
import { VALUE } from './value-box';

function PickerRow({
  kind,
  label,
  issue,
  open,
  onOpenChange,
  children
}: {
  kind: FieldPickerKind;
  label: string;
  issue: Issue;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const { label: keyLabel } = useShortcuts();
  const hint = {
    status: 'issueStatus',
    assignee: 'issueAssign',
    priority: 'issuePriority',
    labels: 'issueLabels',
    iteration: null
  } as const;
  const id = hint[kind];
  return (
    <Row label={label}>
      <Popover open={open} onOpenChange={onOpenChange}>
        <PopoverTrigger
          aria-label={label}
          data-tip={id ? keyLabel(id) : undefined}
          className={VALUE}
        >
          {children}
        </PopoverTrigger>
        <PopoverContent align='start' className='w-64 gap-0 p-0'>
          <IssuePickerContent kind={kind} targets={[issue]} onClose={() => onOpenChange(false)} />
        </PopoverContent>
      </Popover>
    </Row>
  );
}

type Props = {
  issue: Issue;
  parent: Issue | null;
  fields: IssueField[];
  open: FieldPickerKind | null;
  onOpen: (kind: FieldPickerKind | null) => void;
  /** An edit made from the sidebar: the patch for the host and how the row looks meanwhile. */
  onPatch: (patch: IssuePatch, change: RowChange) => void;
  /** More below the properties, such as the personal notes card. */
  children?: React.ReactNode;
};

/** The properties down the right side. Each value is a button that opens its picker. */
export function IssueProperties({ issue, parent, fields, open, onOpen, onPatch, children }: Props) {
  const copy = COPY.issues.detail;
  const set = (kind: FieldPickerKind) => (next: boolean) => onOpen(next ? kind : null);
  const created = toUnixSeconds(issue.createdAt);
  const updated = toUnixSeconds(issue.updatedAt);
  return (
    <aside
      aria-label={copy.properties}
      className='flex w-[280px] shrink-0 flex-col gap-0.5 overflow-y-auto p-3 shadow-[inset_1px_0_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'
    >
      <h2 className='px-2 pb-1.5 text-xs font-medium text-foreground-subtle'>{copy.properties}</h2>
      <PickerRow
        kind='status'
        label={copy.status}
        issue={issue}
        open={open === 'status'}
        onOpenChange={set('status')}
      >
        <StatusIcon category={issue.category} />
        {issue.state}
      </PickerRow>
      <PickerRow
        kind='priority'
        label={copy.priority}
        issue={issue}
        open={open === 'priority'}
        onOpenChange={set('priority')}
      >
        <PriorityIcon priority={issue.priority} />
        {COPY.issues.priorities[issue.priority]}
      </PickerRow>
      <PickerRow
        kind='assignee'
        label={copy.assignee}
        issue={issue}
        open={open === 'assignee'}
        onOpenChange={set('assignee')}
      >
        <PersonAvatar person={issue.assignee} instanceId={issue.instanceId} size={18} />
        <span className='truncate'>{issue.assignee?.name ?? copy.unassigned}</span>
      </PickerRow>
      <PickerRow
        kind='labels'
        label={copy.labels}
        issue={issue}
        open={open === 'labels'}
        onOpenChange={set('labels')}
      >
        {issue.labels.length > 0 ? (
          <span className='flex flex-wrap gap-1.5'>
            {issue.labels.map((label) => (
              <LabelPill key={label.name} label={label} />
            ))}
          </span>
        ) : (
          <span className='text-foreground-subtle'>{copy.noLabels}</span>
        )}
      </PickerRow>
      <PickerRow
        kind='iteration'
        label={copy.iteration}
        issue={issue}
        open={open === 'iteration'}
        onOpenChange={set('iteration')}
      >
        <span className={cn('truncate', !issue.iteration && 'text-foreground-subtle')}>
          {issue.iteration ?? copy.noIteration}
        </span>
      </PickerRow>
      <div className='my-2 h-px bg-white/6' />
      <Row label={copy.project}>
        <span className='flex min-h-8 items-center px-2 text-[13px]'>{issue.project}</span>
      </Row>
      <Row label={copy.kind}>
        <span className='flex min-h-8 items-center px-2 text-[13px]'>{issue.kind}</span>
      </Row>
      <Row label={copy.estimate}>
        <EstimateValue issue={issue} onPatch={onPatch} />
      </Row>
      <Row label={copy.parent}>
        <ParentValue issue={issue} parent={parent} onPatch={onPatch} />
      </Row>
      <IssueFields
        fields={fields}
        onSave={({ field, kind }, value) => onPatch({ fields: [{ field, kind, value }] }, {})}
      />
      <div className='my-2 h-px bg-white/6' />
      <Row label={copy.created}>
        <span className='flex min-h-8 items-center px-2 text-[13px] text-foreground-muted'>
          {created === null ? '' : formatAgo(created, COPY.issues.ago)}
        </span>
      </Row>
      <Row label={copy.updated}>
        <span className='flex min-h-8 items-center px-2 text-[13px] text-foreground-muted'>
          {updated === null ? '' : formatAgo(updated, COPY.issues.ago)}
        </span>
      </Row>
      {children}
    </aside>
  );
}
