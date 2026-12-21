import { useState, type ReactNode } from 'react';

import { useQueries } from '@tanstack/react-query';

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { Popover, PopoverContent } from '@/components/ui/popover';
import { usePeopleSearch } from '@/hooks/use-people-search';
import type { Issue, IssueLabel, IssueOptions, IssuePerson } from '@/lib/bindings.gen';
import { commonKinds } from '@/lib/issues-kind';
import {
  assigneeChange,
  groupByProject,
  labelsChange,
  PRIORITIES,
  stateChange,
  statesOfKind
} from '@/lib/issues-model';
import { useIssueFixtures } from '@/lib/issues-queries/core';
import { issueOptionsQuery } from '@/lib/issues-queries/detail';
import { useIssueKindChange } from '@/lib/issues-queries/kind-change';
import { useIssueActions } from '@/lib/issues-queries/mutations';
import { searchedPeople } from '@/lib/people';

import { COPY } from '@/constants';

import { ParentPicker } from '../$instance/-components/issue-estimate-parent';
import { PersonAvatar } from './issue-chips';
import { PriorityIcon, StatusIcon } from './issue-icons';

export type PickerKind =
  | 'status'
  | 'priority'
  | 'assignee'
  | 'labels'
  | 'iteration'
  | 'kind'
  | 'parent';

/** The pickers that change a field of the issues they are given. A parent has its own. */
export type FieldPickerKind = Exclude<PickerKind, 'parent' | 'kind'>;

/** The pickers of the list, which also has the one that changes the kind of many issues. */
export type ListPickerKind = FieldPickerKind | 'kind';

type Choice = {
  value: string;
  label: string;
  icon?: ReactNode;
  checked?: boolean;
  /** A key that picks this one while the search box is empty. */
  hint?: string;
  /** More text the search box also matches, such as a sign-in name. */
  search?: string;
};

/** The text a search matches, lower case and without accents, so "zoe" finds "Zoë". */
const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** The list inside every picker: a search box and rows with an icon, a name and a tick. */
export function ChoiceList({
  label,
  choices,
  onSelect,
  loading,
  search
}: {
  label: string;
  choices: Choice[];
  onSelect: (value: string) => void;
  loading?: boolean;
  /** Takes over the search box, for a list the host searches. The choices are then already matched. */
  search?: { value: string; onChange: (value: string) => void };
}) {
  return (
    <Command
      shouldFilter={!search}
      // Every word typed has to be in the row, in any order.
      filter={(value, search) =>
        fold(search)
          .split(/[\s,]+/)
          .filter(Boolean)
          .every((word) => value.includes(word))
          ? 1
          : 0
      }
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
      <CommandInput
        placeholder={COPY.issues.pickers.filter(label)}
        value={search?.value}
        onValueChange={search?.onChange}
      />
      <CommandList>
        <CommandEmpty>
          {loading ? COPY.issues.pickers.loading : COPY.issues.pickers.none}
        </CommandEmpty>
        <CommandGroup>
          {choices.map((choice) => (
            <CommandItem
              key={choice.value}
              value={fold(`${choice.label} ${choice.search ?? ''} ${choice.value}`)}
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
  current?: string,
  keyOf: (person: IssuePerson) => string = (person) => person.id
): Choice[] => [
  {
    value: '',
    label: COPY.issues.pickers.unassigned,
    icon: <PersonAvatar person={null} instanceId={instanceId} />,
    checked: current === ''
  },
  ...people.map((person) => ({
    value: keyOf(person),
    label: person.name,
    search: person.username,
    icon: <PersonAvatar person={person} instanceId={instanceId} />,
    checked: current === keyOf(person)
  }))
];

/**
 * People of an issue's project, found as you type. The project's own list answers at once and the
 * host is asked too, so someone outside the project's teams can still be assigned.
 */
export function PersonList({
  label,
  instanceId,
  project,
  roster,
  current,
  keyOf = (person) => person.id,
  loading,
  onSelect
}: {
  label: string;
  instanceId: number;
  project: string;
  roster: IssuePerson[];
  current?: string;
  keyOf?: (person: IssuePerson) => string;
  loading?: boolean;
  onSelect: (value: string, person: IssuePerson | null) => void;
}) {
  const [query, setQuery] = useState('');
  const found = usePeopleSearch(instanceId, project, query);
  const people = searchedPeople(
    roster,
    found.people.map((person) => ({ ...person, avatarUrl: null })),
    query
  );
  const choices = personChoices(people, instanceId, current, keyOf);
  return (
    <ChoiceList
      label={label}
      loading={loading || found.pending}
      choices={query.trim() === '' ? choices : choices.slice(1)}
      search={{ value: query, onChange: setQuery }}
      onSelect={(value) =>
        onSelect(value, people.find((person) => keyOf(person) === value) ?? null)
      }
    />
  );
}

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

/** A person by sign-in name, as the same person has the same one in every organisation. */
const byUsername = (person: IssuePerson) => person.username.toLowerCase() || person.id;

/**
 * One picker for one or more issues. A selection can span projects and accounts, so it is split per
 * account and project, each part reads its own options, and each issue gets the change in its own
 * terms: its own kind's states, its own account's person.
 */
export function IssuePickerContent({
  kind,
  targets,
  onClose
}: {
  kind: ListPickerKind;
  targets: Issue[];
  onClose: () => void;
}) {
  const fixtures = useIssueFixtures();
  const groups = groupByProject(targets);
  const loaded = useQueries({
    queries: groups.map((group) =>
      issueOptionsQuery(fixtures, group.issues[0].instanceId, group.issues[0].project)
    )
  });
  const { update } = useIssueActions();
  const changeKind = useIssueKindChange();
  const first = targets[0];
  if (!first) return null;
  const optionsOf = (issue: Issue): IssueOptions | undefined => {
    const index = groups.findIndex((group) => group.issues.includes(issue));
    return loaded[index]?.data;
  };
  const isPending = loaded.some((result) => result.isPending);
  const send = (...args: Parameters<typeof update.mutate>) => update.mutate(...args);

  if (kind === 'priority') {
    return (
      <ChoiceList
        label={COPY.issues.filters.priority}
        choices={priorityChoices(shared(targets, (issue) => issue.priority))}
        onSelect={(value) => {
          const priority = Number(value);
          for (const issue of targets) {
            send({
              issue,
              // Zero is "no priority", which the host stores as an empty field.
              patch: {
                priority: priority === 0 ? { op: 'clear' } : { op: 'set', value: priority }
              },
              change: { priority }
            });
          }
          onClose();
        }}
      />
    );
  }

  if (kind === 'status') {
    // Only states every selected issue can move to, each from the states of its own kind.
    const lists = targets.map((issue) => statesOfKind(optionsOf(issue), issue.kind));
    const common = (lists[0] ?? []).filter((state) =>
      lists.every((list) => list.some((item) => item.name === state.name))
    );
    const current = shared(targets, (issue) => issue.state);
    return (
      <ChoiceList
        label={COPY.issues.filters.status}
        loading={isPending}
        choices={common.map((state) => ({
          value: state.name,
          label: state.name,
          icon: <StatusIcon category={state.category} />,
          checked: current === state.name
        }))}
        onSelect={(value) => {
          for (const issue of targets) {
            const state = statesOfKind(optionsOf(issue), issue.kind).find(
              (item) => item.name === value
            );
            if (state) send({ issue, patch: { state: state.name }, change: stateChange(state) });
          }
          onClose();
        }}
      />
    );
  }

  if (kind === 'assignee') {
    const people = new Map<string, IssuePerson>();
    for (const result of loaded) {
      for (const person of result.data?.people ?? []) people.set(byUsername(person), person);
    }
    const current = shared(targets, (issue) => (issue.assignee ? byUsername(issue.assignee) : ''));
    return (
      <PersonList
        label={COPY.issues.filters.assignee}
        instanceId={first.instanceId}
        project={first.project}
        roster={[...people.values()]}
        current={current}
        keyOf={byUsername}
        loading={isPending}
        onSelect={(value, picked) => {
          for (const issue of targets) {
            const person =
              (optionsOf(issue)?.people ?? []).find((item) => byUsername(item) === value) ??
              (issue.instanceId === first.instanceId ? picked : null);
            // A person who is not in this issue's account cannot be assigned there. It is skipped.
            if (value !== '' && !person) continue;
            send({
              issue,
              patch: { assigneeId: person ? { op: 'set', value: person.id } : { op: 'clear' } },
              change: assigneeChange(person)
            });
          }
          onClose();
        }}
      />
    );
  }

  if (kind === 'kind') {
    const current = shared(targets, (issue) => issue.kind);
    return (
      <ChoiceList
        label={COPY.issues.bulk.kind}
        loading={isPending}
        choices={commonKinds(loaded.map((result) => result.data)).map((name) => ({
          value: name,
          label: name,
          checked: current === name
        }))}
        onSelect={(name) => {
          changeKind.mutate({ issues: targets, kind: name });
          onClose();
        }}
      />
    );
  }

  if (kind === 'iteration') {
    // Sprint paths start with the project, so they only make sense inside one project.
    if (groups.length > 1) {
      return (
        <p className='p-3 text-[13px] text-foreground-muted'>{COPY.issues.states.mixedProjects}</p>
      );
    }
    const current = shared(targets, (issue) => issue.iteration ?? '');
    return (
      <ChoiceList
        label={COPY.issues.pickers.iteration}
        loading={isPending}
        choices={[
          { value: '', label: COPY.issues.pickers.noIteration, checked: current === '' },
          ...(loaded[0]?.data?.iterations ?? []).map((name) => ({
            value: name,
            label: name,
            checked: current === name
          }))
        ]}
        onSelect={(value) => {
          for (const issue of targets) {
            send({
              issue,
              patch: { iteration: value === '' ? { op: 'clear' } : { op: 'set', value } },
              change: { iteration: value || null }
            });
          }
          onClose();
        }}
      />
    );
  }

  // Labels stay open so several can be ticked. A label counts as set when every issue has it.
  const labels = new Map<string, IssueLabel>();
  for (const result of loaded) {
    for (const label of result.data?.labels ?? []) labels.set(label.name, label);
  }
  const everyHas = (name: string) =>
    targets.every((issue) => issue.labels.some((item) => item.name === name));
  return (
    <ChoiceList
      label={COPY.issues.filters.label}
      loading={isPending}
      choices={labelChoices([...labels.values()], everyHas)}
      onSelect={(name) => {
        const remove = everyHas(name);
        const added = labels.get(name);
        for (const issue of targets) {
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
  onClose,
  onParent
}: {
  request: PickerRequest | null;
  resolve: (keys: string[]) => Issue[];
  onClose: () => void;
  /** The parent that was chosen for the issues, or `null` to remove it. */
  onParent: (targets: Issue[], parent: Issue | null) => void;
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
        {request && targets.length > 0 && request.kind === 'parent' && (
          <ParentPicker
            instanceId={targets[0].instanceId}
            excludeId={targets.length === 1 ? targets[0].id : undefined}
            onChoose={(parent) => {
              onClose();
              if (parent) onParent(targets, parent);
            }}
          />
        )}
        {request && targets.length > 0 && request.kind !== 'parent' && (
          <IssuePickerContent kind={request.kind} targets={targets} onClose={onClose} />
        )}
      </PopoverContent>
    </Popover>
  );
}
