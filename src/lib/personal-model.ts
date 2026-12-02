// Only type imports from the app, so `node --test src/lib/personal-model.test.mjs` can read this file.
import type { PersonalItem } from '@/lib/bindings.gen';

/**
 * Personal notes and todos belong to a place. The places that relate to where the user is (a
 * branch, the request on it, the issue the request closes) are worked out here, with no host call,
 * from facts the app already holds.
 */

export type ScopeKind = 'request' | 'issue' | 'branch' | 'general';
export type Scope = { kind: ScopeKind; key: string };

/** Why a place shows here: it is this place, or it is linked to it. */
export type ScopeRef = Scope & { relation: 'here' | 'linked' };

export const GENERAL: Scope = { kind: 'general', key: '' };

export const requestKey = (instanceId: number, projectId: number, iid: number) =>
  `${instanceId}:${projectId}:${iid}`;
export const issueKey = (instanceId: number, id: number) => `${instanceId}:${id}`;
/** The key holds the host and path, not the local repo, so a new clone of the project keeps its notes. */
export const branchKey = (instanceId: number, projectPath: string, branch: string) =>
  `${instanceId}:${projectPath}:${branch}`;

export const scopeId = (scope: Scope) => `${scope.kind}|${scope.key}`;

/** The short name of a place for a chip: `!12`, `#456`, a branch name, or General. */
export function scopeLabel(scope: Scope): string {
  if (scope.kind === 'general') return '';
  const parts = scope.key.split(':');
  if (scope.kind === 'request') return `!${parts[2] ?? ''}`;
  if (scope.kind === 'issue') return `#${parts[1] ?? ''}`;
  return parts.slice(2).join(':');
}

export type Place =
  | { kind: 'request'; instanceId: number; projectId: number; iid: number }
  | { kind: 'issue'; instanceId: number; id: number }
  | { kind: 'branch'; instanceId: number; projectPath: string; branch: string }
  | { kind: 'general' };

export const placeScope = (place: Place): Scope => {
  if (place.kind === 'request')
    return { kind: 'request', key: requestKey(place.instanceId, place.projectId, place.iid) };
  if (place.kind === 'issue') return { kind: 'issue', key: issueKey(place.instanceId, place.id) };
  if (place.kind === 'branch')
    return {
      kind: 'branch',
      key: branchKey(place.instanceId, place.projectPath, place.branch)
    };
  return GENERAL;
};

/** What the app knows about one request. `workItemIds` are the numbers its title, branch and text name. */
export type RequestFact = {
  instanceId: number;
  projectId: number;
  iid: number;
  projectPath: string;
  sourceBranch: string;
  workItemIds: number[];
};

export type Facts = {
  requests: RequestFact[];
  /** The issue numbers linked to a request, by request key. */
  linkedIssues: Record<string, number[]>;
  /** For an issue place: the requests the issue page lists as linked. */
  issueRequests: Array<{ instanceId: number; projectId: number; iid: number }>;
  /** For a branch place: the work item numbers the branch name holds. */
  branchWorkItemIds?: number[];
};

export const EMPTY_FACTS: Facts = { requests: [], linkedIssues: {}, issueRequests: [] };

const factKey = (fact: Pick<RequestFact, 'instanceId' | 'projectId' | 'iid'>) =>
  requestKey(fact.instanceId, fact.projectId, fact.iid);

/**
 * Every place that relates to `place`, this one first. A todo written on an issue shows on the
 * request that closes it and on that request's branch, and the other way round. A request is
 * tied to a branch by its source branch on the same host and project, and to an issue by a link
 * on the host or by a work item number its title, branch or text names.
 */
export function resolveScopes(place: Place, facts: Facts = EMPTY_FACTS): ScopeRef[] {
  const out: ScopeRef[] = [];
  const seen = new Set<string>();
  const add = (scope: Scope, relation: ScopeRef['relation']) => {
    const id = scopeId(scope);
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ ...scope, relation });
  };
  const addRequest = (fact: RequestFact) => {
    add({ kind: 'request', key: factKey(fact) }, 'linked');
    add(
      { kind: 'branch', key: branchKey(fact.instanceId, fact.projectPath, fact.sourceBranch) },
      'linked'
    );
    const linked = facts.linkedIssues[factKey(fact)] ?? [];
    for (const id of [...linked, ...fact.workItemIds]) {
      add({ kind: 'issue', key: issueKey(fact.instanceId, id) }, 'linked');
    }
  };

  add(placeScope(place), 'here');
  if (place.kind === 'general') return out;

  if (place.kind === 'request') {
    const fact = facts.requests.find(
      (item) => factKey(item) === requestKey(place.instanceId, place.projectId, place.iid)
    );
    if (fact) addRequest(fact);
    return out;
  }

  if (place.kind === 'branch') {
    for (const id of facts.branchWorkItemIds ?? []) {
      add({ kind: 'issue', key: issueKey(place.instanceId, id) }, 'linked');
    }
    for (const fact of facts.requests) {
      if (
        fact.instanceId === place.instanceId &&
        fact.projectPath === place.projectPath &&
        fact.sourceBranch === place.branch
      ) {
        addRequest(fact);
      }
    }
    return out;
  }

  // An issue: the requests the issue page lists, and the requests that name or link the issue.
  const requests: RequestFact[] = [];
  for (const ref of facts.issueRequests) {
    const fact = facts.requests.find((item) => factKey(item) === factKey(ref));
    if (fact) requests.push(fact);
    else
      add({ kind: 'request', key: requestKey(ref.instanceId, ref.projectId, ref.iid) }, 'linked');
  }
  for (const fact of facts.requests) {
    if (fact.instanceId !== place.instanceId) continue;
    const linked = facts.linkedIssues[factKey(fact)] ?? [];
    if (linked.includes(place.id) || fact.workItemIds.includes(place.id)) requests.push(fact);
  }
  for (const fact of requests) addRequest(fact);
  return out;
}

/** The numbers a branch name or a request title names, as the caller extracted them, joined once. */
export const uniqueIds = (...lists: number[][]) => [...new Set(lists.flat())];

/** The items of the places, split by where they were written, the current place first. */
export function groupByScope(items: PersonalItem[], refs: ScopeRef[]) {
  const order = new Map(refs.map((ref, index) => [scopeId(ref), index]));
  const groups = new Map<
    string,
    { scope: Scope; relation: ScopeRef['relation']; items: PersonalItem[] }
  >();
  for (const item of items) {
    const scope: Scope = { kind: item.scopeKind as ScopeKind, key: item.scopeKey };
    const id = scopeId(scope);
    const found = groups.get(id);
    if (found) found.items.push(item);
    else
      groups.set(id, {
        scope,
        relation: refs.find((ref) => scopeId(ref) === id)?.relation ?? 'linked',
        items: [item]
      });
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (order.get(a) ?? 99) - (order.get(b) ?? 99))
    .map(([, group]) => group);
}

// Due dates

export type DueState = 'overdue' | 'today' | 'soon' | 'later';

const pad = (value: number) => String(value).padStart(2, '0');

/** `YYYY-MM-DD` for a date, in the person's own time zone. */
export const dateText = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** The day part of a due text, and the time part when it has one. */
export function splitDue(due: string) {
  return { day: due.slice(0, 10), time: due.length > 10 ? due.slice(11, 16) : '' };
}

/** How a due date stands against today. `soon` is within the next three days. */
export function dueState(due: string, now: Date = new Date()): DueState {
  const { day } = splitDue(due);
  const today = dateText(now);
  if (day < today) return 'overdue';
  if (day === today) return 'today';
  const limit = new Date(now);
  limit.setDate(limit.getDate() + 3);
  return day <= dateText(limit) ? 'soon' : 'later';
}

/** The moment a due todo should remind: its time, or `hour` o'clock on a date with no time. */
export function reminderTime(due: string, hour = 9): number {
  const { day, time } = splitDue(due);
  const [year, month, date] = day.split('-').map(Number);
  const [h, m] = time ? time.split(':').map(Number) : [hour, 0];
  return new Date(year, month - 1, date, h, m).getTime();
}

// Lists

export type SortMode = 'manual' | 'newest' | 'oldest';
export type DoneMode = 'show' | 'hide' | 'afterDays';

/** Pinned first. Then the user's own order, or the creation time, newest or oldest first. */
export function sortItems(items: PersonalItem[], mode: SortMode): PersonalItem[] {
  const rank = (a: PersonalItem, b: PersonalItem) =>
    mode === 'newest'
      ? (b.createdAt ?? 0) - (a.createdAt ?? 0)
      : mode === 'oldest'
        ? (a.createdAt ?? 0) - (b.createdAt ?? 0)
        : a.position - b.position || a.id - b.id;
  return [...items].sort((a, b) => Number(b.pinned) - Number(a.pinned) || rank(a, b));
}

/** Whether a done todo still shows, by the user's choice. Open items always show. */
export function showsDone(item: PersonalItem, mode: DoneMode, days: number, now = Date.now()) {
  if (!item.done) return true;
  if (mode === 'show') return true;
  if (mode === 'hide') return false;
  return item.doneAt !== null && now - item.doneAt < days * 86_400_000;
}

export type TodoFilter = 'open' | 'done' | 'due';

/** The filters of the todo page. `due` is what is overdue or due today. */
export function matchesFilter(item: PersonalItem, filter: TodoFilter, now: Date = new Date()) {
  if (filter === 'done') return item.done;
  if (item.done) return false;
  if (filter === 'open') return true;
  if (!item.due) return false;
  const state = dueState(item.due, now);
  return state === 'overdue' || state === 'today';
}

/** The first line of a note, without markdown marks, to name it in a list or a result. */
export function noteTitle(body: string): string {
  const line = body.split('\n').find((text) => text.trim() !== '') ?? '';
  return line
    .replace(/^[#>*\-\s]+/, '')
    .replace(/[*_`]/g, '')
    .trim();
}
