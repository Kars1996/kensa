import { useMemo } from 'react';

import { useRegisterPlace } from '@/hooks/use-personal-place';
import { useSetting } from '@/hooks/use-setting';
import type { LinkedRequest } from '@/lib/bindings.gen';
import type { Place } from '@/lib/personal-model';
import { usePersonalItems, usePersonalScopes } from '@/lib/personal-queries';
import { cn } from '@/lib/utils';

import { PERSONAL_COPY } from '@/constants';

import { PersonalNotesCard } from './notes-card';
import { TodoAdder } from './todo-adder';
import { TodoSections } from './todo-sections';

type RequestProps = {
  instanceId: number;
  projectId: number;
  iid: number;
  title: string;
  projectPath: string;
  sourceBranch: string;
  description: string;
  /** Where the card is mounted. The card shows only where the user's setting says. */
  slot: 'side' | 'below';
};

function RequestNotesInner({
  instanceId,
  projectId,
  iid,
  title,
  projectPath,
  sourceBranch,
  description
}: RequestProps) {
  const place = useMemo<Place>(
    () => ({ kind: 'request', instanceId, projectId, iid }),
    [instanceId, projectId, iid]
  );
  const self = useMemo(
    () => ({ projectPath, sourceBranch, title }),
    [projectPath, sourceBranch, title]
  );
  const refs = usePersonalScopes(place, { text: description, self });
  const label = `!${iid} ${title}`;
  const context = useMemo(() => ({ refs, label }), [refs, label]);
  useRegisterPlace({ place, refs, label });
  return <PersonalNotesCard context={context} />;
}

/** The "Your notes" card of a pull or merge request. */
export function RequestNotes(props: RequestProps) {
  const [on] = useSetting('personalOnRequests');
  const [placement] = useSetting('personalPlacement');
  if (!on || placement !== props.slot) return null;
  return <RequestNotesInner {...props} />;
}

type IssueProps = {
  instanceId: number;
  id: number;
  issueRef: string;
  title: string;
  /** The requests the host lists as linked. They bring their branches and notes with them. */
  requests?: LinkedRequest[];
};

const NO_REQUESTS: LinkedRequest[] = [];

function IssueNotesInner({ instanceId, id, issueRef, title, requests = NO_REQUESTS }: IssueProps) {
  const place = useMemo<Place>(() => ({ kind: 'issue', instanceId, id }), [instanceId, id]);
  const issueRequests = useMemo(
    () =>
      requests
        // A request with no connected host cannot be placed.
        .filter((request) => request.instanceId !== 0)
        .map(({ instanceId: host, projectId, iid }) => ({ instanceId: host, projectId, iid })),
    [requests]
  );
  const refs = usePersonalScopes(place, { issueRequests });
  const label = `${issueRef} ${title}`;
  const context = useMemo(() => ({ refs, label }), [refs, label]);
  useRegisterPlace({ place, refs, label });
  return <PersonalNotesCard context={context} className='mt-4' compact />;
}

/** The "Your notes" card in the sidebar of an issue. */
export function IssueNotes(props: IssueProps) {
  const [on] = useSetting('personalOnIssues');
  if (!on) return null;
  return <IssueNotesInner {...props} />;
}

function IssuePeekInner({ instanceId, id, issueRef, title, requests = NO_REQUESTS }: IssueProps) {
  const place = useMemo<Place>(() => ({ kind: 'issue', instanceId, id }), [instanceId, id]);
  const issueRequests = useMemo(
    () =>
      requests
        .filter((request) => request.instanceId !== 0)
        .map(({ instanceId: host, projectId, iid }) => ({ instanceId: host, projectId, iid })),
    [requests]
  );
  const refs = usePersonalScopes(place, { issueRequests });
  const label = `${issueRef} ${title}`;
  const context = useMemo(() => ({ refs, label }), [refs, label]);
  useRegisterPlace({ place, refs, label });
  const { data: items = [] } = usePersonalItems(refs);
  const open = items.filter((item) => item.kind === 'todo' && !item.done).length;
  return (
    <section aria-label={PERSONAL_COPY.peek.title} className='flex flex-col gap-1.5'>
      <h3 className='flex items-center gap-2 text-xs font-medium text-foreground-subtle'>
        {PERSONAL_COPY.peek.title}
        <span className={cn('tabular-nums', open === 0 && 'opacity-60')}>
          {PERSONAL_COPY.card.openCount(open)}
        </span>
      </h3>
      <TodoAdder context={context} />
      <TodoSections items={items} refs={refs} filter='open' flat />
    </section>
  );
}

/** A compact strip of your open todos and a line to add one, for the preview beside the issue list. */
export function IssuePeekTodos(props: IssueProps) {
  const [on] = useSetting('personalOnIssues');
  if (!on) return null;
  return <IssuePeekInner {...props} />;
}
