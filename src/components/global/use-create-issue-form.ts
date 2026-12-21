import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

import { closeCreateIssue, type CreateIssueRequest } from '@/hooks/use-create-issue';
import { useSetting } from '@/hooks/use-setting';
import type { Issue, IssuePerson } from '@/lib/bindings.gen';
import { hostOf } from '@/lib/hosts';
import { issuesFrom } from '@/lib/issue-cache';
import { suggestKind } from '@/lib/issue-kind';
import { firstStateOf, statesOfKind } from '@/lib/issues-model';
import { useIssueInstances } from '@/lib/issues-queries/core';
import { useIssueOptions } from '@/lib/issues-queries/detail';
import { useIssueActions, useIssueUpload } from '@/lib/issues-queries/mutations';
import { queryKeys } from '@/lib/query-keys';

/** The project most of the issues already loaded for an account are in, from the saved lists. */
export function mostUsedProject(queryClient: QueryClient, instanceId: number): string {
  const counts = new Map<string, number>();
  for (const [, data] of queryClient.getQueriesData({ queryKey: queryKeys.issues })) {
    for (const issue of issuesFrom(data)) {
      if (issue.instanceId === instanceId)
        counts.set(issue.project, (counts.get(issue.project) ?? 0) + 1);
    }
  }
  let best = '';
  let most = 0;
  for (const [name, count] of counts) {
    if (count > most) {
      best = name;
      most = count;
    }
  }
  return best;
}

export function suggestedProject(
  projects: string[],
  asked: string | undefined,
  last: { instanceId: number; project: string },
  instanceId: number,
  common: string
): string {
  const has = (name: string | undefined) =>
    name !== undefined &&
    name !== '' &&
    projects.some((item) => item.toLowerCase() === name.toLowerCase());
  const pick = (name: string | undefined) =>
    projects.find((item) => item.toLowerCase() === name?.toLowerCase()) ?? '';
  if (has(asked)) return pick(asked);
  if (last.instanceId === instanceId && has(last.project)) return pick(last.project);
  if (has(common)) return pick(common);
  return projects[0] ?? '';
}

export type FormProps = {
  request: CreateIssueRequest;
  expanded: boolean;
  onToggleExpanded: () => void;
};

export function useCreateIssueForm(props: FormProps) {
  const { request } = props;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { instances } = useIssueInstances();
  const { create } = useIssueActions();
  const [last, setLast] = useSetting('issuesCreateLast');
  const [instanceId, setInstanceId] = useState(
    request.instanceId ??
      (instances.some((instance) => instance.id === last.instanceId)
        ? last.instanceId
        : instances[0].id)
  );
  const [project, setProject] = useState('');
  // `null` until the person picks a type or takes the suggestion. Then it stays as it is.
  const [pickedKind, setPickedKind] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [pickedState, setPickedState] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignee, setAssignee] = useState<IssuePerson | null>(null);
  const assigneeId = assignee?.id ?? null;
  const [priority, setPriority] = useState(0);
  const [labels, setLabels] = useState<string[]>([]);
  const [iteration, setIteration] = useState<string | null>(null);
  const [parent, setParent] = useState<Issue | null>(null);
  const [more, setMore] = useState(false);
  const [version, setVersion] = useState(0);
  const [uploading, setUploading] = useState(0);
  const [openFiles, setOpenFiles] = useState<(() => void) | null>(null);
  const [made, setMade] = useState<{ key: string; instanceId: number; id: number } | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const host = hostOf(instances.find((instance) => instance.id === instanceId));
  // The issue does not exist yet, so a file only gets an address. It is attached once the text is saved.
  const upload = useIssueUpload(instanceId, null);

  const { data: all } = useIssueOptions(instanceId, null);
  const projects = useMemo(() => all?.projects ?? [], [all]);
  // The project is chosen for the person: the one asked for, the one last used, the one most of the
  // loaded issues are in, then the first. Its types, people and states load as soon as it is chosen.
  const chosenProject =
    project ||
    suggestedProject(
      projects,
      request.project,
      last,
      instanceId,
      mostUsedProject(queryClient, instanceId)
    );
  const { data: options } = useIssueOptions(
    instanceId,
    chosenProject || null,
    chosenProject !== ''
  );
  const known = options;
  const kinds = useMemo(() => known?.kinds ?? [], [known]);
  const lastKind =
    last.instanceId === instanceId && last.project === chosenProject ? last.kind : '';
  const kind = pickedKind ?? (kinds.includes(lastKind) ? lastKind : (kinds[0] ?? ''));
  const people = known?.people ?? [];
  const person = assignee;

  // A guess from the words so far. It is only offered, never applied, once the person has chosen.
  const suggestion = useMemo(
    () => suggestKind(title, description, kinds),
    [title, description, kinds]
  );
  const showSuggestion =
    pickedKind === null && suggestion !== null && suggestion !== kind && suggestion !== dismissed;

  const kindStates = statesOfKind(known, kind);
  const startState =
    pickedState ??
    kindStates.find((state) => state.name === request.state)?.name ??
    (request.category ? firstStateOf(kindStates, request.category)?.name : undefined) ??
    null;
  const shownState = kindStates.find((state) => state.name === (startState ?? kindStates[0]?.name));

  // A change of account starts the project and the people over, as they belong to the account.
  const changeAccount = (id: number) => {
    setInstanceId(id);
    setProject('');
    setPickedKind(null);
    setPickedState(null);
    setAssignee(null);
    setLabels([]);
    setIteration(null);
    setParent(null);
  };
  const changeProject = (name: string) => {
    setProject(name);
    setPickedKind(null);
    setPickedState(null);
    setAssignee(null);
    setLabels([]);
    setIteration(null);
  };
  const changeKind = (next: string) => {
    setPickedKind(next);
    // A state that this type does not have must not travel along.
    if (pickedState && !statesOfKind(known, next).some((state) => state.name === pickedState)) {
      setPickedState(null);
    }
  };

  // The type comes from the project, so Create waits until the project's types have loaded.
  const ready =
    title.trim() !== '' &&
    chosenProject !== '' &&
    kind !== '' &&
    !create.isPending &&
    uploading === 0;
  // Ctrl+Enter in the editor reaches both the editor and the form before React renders again, so
  // `ready` is still true for the second call. A ref closes that gap.
  const sending = useRef(false);
  const submit = () => {
    if (!ready || sending.current) return;
    sending.current = true;
    create.mutate(
      {
        instanceId,
        issue: {
          project: chosenProject,
          kind,
          title: title.trim(),
          description,
          assigneeId,
          priority: priority || null,
          labels,
          state: startState,
          iteration,
          parentId: parent?.id ?? null
        }
      },
      {
        onSettled: () => {
          sending.current = false;
        },
        onSuccess: (issue) => {
          setLast({ instanceId, project: chosenProject, kind });
          if (more) {
            setMade({ key: issue.key, instanceId: issue.instanceId, id: issue.id });
            setTitle('');
            setDescription('');
            setVersion((value) => value + 1);
            titleRef.current?.focus();
            return;
          }
          closeCreateIssue();
          void navigate({
            to: '/issues/$instance/$id',
            params: { instance: String(issue.instanceId), id: String(issue.id) }
          });
        }
      }
    );
  };
  const onKey = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      submit();
    }
  };
  const onAttachReady = useCallback((open: () => void) => setOpenFiles(() => open), []);

  // The title is the first thing to type. It takes the focus when the form opens.
  useEffect(() => {
    titleRef.current?.focus();
  }, []);

  return {
    instances,
    create,
    instanceId,
    setDismissed,
    setPickedState,
    title,
    setTitle,
    description,
    setDescription,
    assigneeId,
    setAssignee,
    priority,
    setPriority,
    labels,
    setLabels,
    iteration,
    setIteration,
    parent,
    setParent,
    more,
    setMore,
    version,
    uploading,
    setUploading,
    openFiles,
    made,
    titleRef,
    host,
    upload,
    projects,
    chosenProject,
    known,
    kinds,
    kind,
    people,
    person,
    suggestion,
    showSuggestion,
    kindStates,
    shownState,
    changeAccount,
    changeProject,
    changeKind,
    ready,
    submit,
    onKey,
    onAttachReady
  };
}
