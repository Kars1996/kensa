import { type ReactNode } from 'react';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { Popover, PopoverContent } from '@/components/ui/popover';
import type { Issue, IssueLabel, IssueOptions, IssuePerson } from '@/lib/bindings.gen';
import { assigneeChange, labelsChange, PRIORITIES, stateChange } from '@/lib/issues-model';
import { useIssueActions, useIssueOptions } from '@/lib/issues-queries';

import { COPY } from '@/constants';

import { PersonAvatar } from './issue-chips';
import { PriorityIcon, StatusIcon } from './issue-icons';

export type PickerKind = 'status' | 'priority' | 'assignee' | 'labels' | 'iteration';

export type Choice = {
  value: string;
  label: string;
  icon?: ReactNode;
  checked?: boolean;
  /** A key that picks this one while the search box is empty. */
  hint?: string;
};

/** The list inside every picker: a search box and rows with an icon, a name and a tick. */
export function ChoiceList({
  label,
  choices,
  onSelect,
  loading
}: {
  label: string;
  choices: Choice[];
  onSelect: (value: string) => void;
  loading?: boolean;
}) {
  return (
    <Command
      // The number keys of the priority list pick a row while nothing is typed.
      onKeyDown={(event) => {
        const target = event.target as HTMLInputElement;
        if (target.value !== '' || event.metaKey || event.ctrlKey || event.altKey) return;
        const hit = choices.find((choice) => choice.hint === event.key);
        if (!hit) return;
        event.preventDefault();
        onSelect(hit.value);
      }}
    >
      <CommandInput placeholder={COPY.issues.pickers.filter(label)} />
      <CommandList>
        <CommandEmpty>
          {loading ? COPY.issues.pickers.loading : COPY.issues.pickers.none}
        </CommandEmpty>
        <CommandGroup>
          {choices.map((choice) => (
            <CommandItem
              key={choice.value}
              value={`${choice.label} ${choice.value}`}
              onSelect={() => onSelect(choice.value)}
              data-checked={choice.checked ?? false}
              className='gap-2.5 py-1.5'
            >
              {choice.icon}
              <span className='min-w-0 flex-1 truncate'>{choice.label}</span>
              {choice.hint && (
                <kbd className='rounded bg-white/8 px-1 font-sans text-[11px] text-foreground-subtle'>
                  {choice.hint}
                </kbd>
              )}
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

/** What every target agrees on, so a bulk picker can tick a row only when all of them have it. */
const shared = <T,>(targets: Issue[], pick: (issue: Issue) => T): T | undefined => {
  const first = pick(targets[0]);
  return targets.every((issue) => pick(issue) === first) ? first : undefined;
};

export const priorityChoices = (current?: number): Choice[] =>
  PRIORITIES.map((priority) => ({
    value: String(priority),
    label: COPY.issues.priorities[priority],
    icon: <PriorityIcon priority={priority} />,
    checked: current === priority,
    hint: String(priority)
  }));

export const personChoices = (
  people: IssuePerson[],
  instanceId: number,
  current?: string
): Choice[] => [
  {
    value: '',
    label: COPY.issues.pickers.unassigned,
    icon: <PersonAvatar person={null} instanceId={instanceId} />,
    checked: current === ''
  },
  ...people.map((person) => ({
    value: person.id,
    label: person.name,
    icon: <PersonAvatar person={person} instanceId={instanceId} />,
    checked: current === person.id
  }))
];

export const labelChoices = (labels: IssueLabel[], has: (name: string) => boolean): Choice[] =>
  labels.map((label) => ({
    value: label.name,
    label: label.name,
    icon: (
      <span
        className='mx-[3px] size-2 rounded-full bg-foreground-subtle'
        style={label.color ? { backgroundColor: label.color } : undefined}
      />
    ),
    checked: has(label.name)
  }));

/**
 * One picker for one or more issues. The options of a project (states, people, labels) decide the
 * choices, so with a mix of projects the first issue's project is used and only its issues change.
 */
export function IssuePickerContent({
  kind,
  targets,
  onClose
}: {
  kind: PickerKind;
  targets: Issue[];
  onClose: () => void;
}) {
  const first = targets[0];
  const { data: options, isPending } = useIssueOptions(
    first?.instanceId ?? 0,
    first?.project ?? null,
    Boolean(first)
  );
  const { update } = useIssueActions();
  if (!first) return null;
  const sameProject = targets.filter(
    (issue) => issue.instanceId === first.instanceId && issue.project === first.project
  );
  const send = (...args: Parameters<typeof update.mutate>) => update.mutate(...args);
  const label = COPY.issues.pickers[kind];
  const opts: IssueOptions | undefined = options;

  if (kind === 'priority') {
    return (
      <ChoiceList
        label={COPY.issues.filters.priority}
        choices={priorityChoices(shared(targets, (issue) => issue.priority))}
        onSelect={(value) => {
          for (const issue of targets) {
            send({
              issue,
              patch: { priority: Number(value) },
              change: { priority: Number(value) }
            });
          }
          onClose();
        }}
      />
    );
  }

  if (kind === 'status') {
    const current = shared(sameProject, (issue) => issue.state);
    return (
      <ChoiceList
        label={COPY.issues.filters.status}
        loading={isPending}
        choices={(opts?.states ?? []).map((state) => ({
          value: state.name,
          label: state.name,
          icon: <StatusIcon category={state.category} />,
          checked: current === state.name
        }))}
        onSelect={(value) => {
          const state = opts?.states.find((item) => item.name === value);
          if (!state) return;
          for (const issue of sameProject) {
            send({ issue, patch: { state: state.name }, change: stateChange(state) });
          }
          onClose();
        }}
      />
    );
  }

  if (kind === 'assignee') {
    const current = shared(sameProject, (issue) => issue.assignee?.id ?? '');
    return (
      <ChoiceList
        label={COPY.issues.filters.assignee}
        loading={isPending}
        choices={personChoices(opts?.people ?? [], first.instanceId, current)}
        onSelect={(value) => {
          const person = opts?.people.find((item) => item.id === value) ?? null;
          for (const issue of sameProject) {
            send({ issue, patch: { assigneeId: value }, change: assigneeChange(person) });
          }
          onClose();
        }}
      />
    );
  }

  if (kind === 'iteration') {
    const current = shared(sameProject, (issue) => issue.iteration ?? '');
    return (
      <ChoiceList
        label={label}
        loading={isPending}
        choices={[
          { value: '', label: COPY.issues.pickers.noIteration, checked: current === '' },
          ...(opts?.iterations ?? []).map((name) => ({
            value: name,
            label: name,
            checked: current === name
          }))
        ]}
        onSelect={(value) => {
          for (const issue of sameProject) {
            send({ issue, patch: { iteration: value }, change: { iteration: value || null } });
          }
          onClose();
        }}
      />
    );
  }

  // Labels stay open so several can be ticked. A label counts as set when every issue has it.
  const everyHas = (name: string) =>
    sameProject.every((issue) => issue.labels.some((item) => item.name === name));
  return (
    <ChoiceList
      label={COPY.issues.filters.label}
      loading={isPending}
      choices={labelChoices(opts?.labels ?? [], everyHas)}
      onSelect={(name) => {
        const remove = everyHas(name);
        const added = opts?.labels.find((item) => item.name === name);
        for (const issue of sameProject) {
          const rest = issue.labels.filter((item) => item.name !== name);
          const next = remove || !added ? rest : [...rest, added];
          send({
            issue,
            patch: { labels: next.map((item) => item.name) },
            change: labelsChange(next)
          });
        }
      }}
    />
  );
}

export type PickerRequest = { kind: PickerKind; keys: string[]; anchor: HTMLElement };

/**
 * The picker for the list: one popover that opens next to the row a key or a menu named. It
 * reads the issues from their keys on each render, so a ticked label shows at once.
 */
export function AnchoredPicker({
  request,
  resolve,
  onClose
}: {
  request: PickerRequest | null;
  resolve: (keys: string[]) => Issue[];
  onClose: () => void;
}) {
  const targets = request ? resolve(request.keys) : [];
  return (
    <Popover
      open={request !== null && targets.length > 0}
      onOpenChange={(open) => !open && onClose()}
    >
      <PopoverContent
        anchor={request?.anchor}
        align='start'
        className='w-64 gap-0 p-0'
        key={request ? `${request.kind}:${request.keys.join(',')}` : 'closed'}
      >
        {request && targets.length > 0 && (
          <IssuePickerContent kind={request.kind} targets={targets} onClose={onClose} />
        )}
      </PopoverContent>
    </Popover>
  );
}
