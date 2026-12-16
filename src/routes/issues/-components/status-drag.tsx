import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent
} from '@dnd-kit/core';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useReducedMotion } from 'motion/react';

import type { Issue, IssueOptions } from '@/lib/bindings.gen';
import { stateChange } from '@/lib/issues-model';
import { useIssueFixtures } from '@/lib/issues-queries/core';
import { issueOptionsQuery } from '@/lib/issues-queries/detail';
import { useIssueActions } from '@/lib/issues-queries/mutations';
import { issueKey } from '@/lib/keys';

import { COPY } from '@/constants';

import {
  isInTarget,
  optionsKey,
  sharedProject,
  stateForDrop,
  type DropTarget
} from '../-lib/issues-board';

/** `ok` can take the drop, `same` is where the issue is already, `blocked` has no such state for it. */
type DropState = 'ok' | 'same' | 'blocked';

type DragState = {
  /** The issues that are being moved: the card in hand, or the whole selection. */
  moving: Issue[];
  movingKeys: Set<string>;
  /** How a target takes what is in hand. `ok` while nothing moves. */
  stateOf: (target: DropTarget) => DropState;
  /** The target that just refused a drop. It shakes for a moment. */
  refused: string | null;
  /** Move issues to a target now. Used by a drop and by the keys. */
  moveTo: (issues: Issue[], target: DropTarget) => Promise<boolean>;
};

const IDLE: DragState = {
  moving: [],
  movingKeys: new Set(),
  stateOf: () => 'ok',
  refused: null,
  moveTo: () => Promise.resolve(false)
};

const DragContext = createContext<DragState>(IDLE);

export const useStatusDrag = () => useContext(DragContext);

/** Look for the zone under the pointer, then for the one the dragged card covers the most. */
const detect: CollisionDetection = (args) => {
  const under = pointerWithin(args);
  return under.length > 0 ? under : rectIntersection(args);
};

const REFUSED_MS = 480;

// Outside the component, so the answer only changes when an answer of the queries does.
const optionsOfResults = (results: Array<{ data: IssueOptions | undefined }>) =>
  results.map((result) => result.data);

type Props = {
  /** Every issue the screen holds, to find what a drag started on. */
  issues: Issue[];
  selected: Set<string>;
  /** The card or row that follows the pointer. */
  renderOverlay: (moving: Issue[]) => ReactNode;
  /** A row was dropped on another row in the parent tree: the issues go under that parent. */
  onReparent?: (issues: Issue[], parent: Issue) => void;
  children: ReactNode;
};

/**
 * Drag issues to change their status. A card or row is dragged by the pointer, a drop zone names a
 * status, and the change is the same one the status picker makes: it shows at once and is taken
 * back with an error when the host refuses. A selection moves as a whole when one of its rows is
 * dragged. A zone that the issue's kind cannot reach does nothing and shakes.
 */
export function StatusDrag({ issues, selected, renderOverlay, onReparent, children }: Props) {
  const client = useQueryClient();
  const fixtures = useIssueFixtures();
  const reduce = useReducedMotion();
  const { update } = useIssueActions();
  const [movingKeys, setMovingKeys] = useState<string[]>([]);
  const [refused, setRefused] = useState<string | null>(null);
  const refusedTimer = useRef(0);
  const byKey = useMemo(() => new Map(issues.map((issue) => [issueKey(issue), issue])), [issues]);
  const moving = useMemo(
    () => movingKeys.flatMap((key) => byKey.get(key) ?? []),
    [movingKeys, byKey]
  );
  const movingSet = useMemo(() => new Set(movingKeys), [movingKeys]);

  // The pointer must travel a little first, so a click on a card still opens it.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  // The states of each project that is on screen or in hand, as each kind has its own.
  const projects = useMemo(() => {
    const found = new Map<string, { instanceId: number; project: string }>();
    const shared = sharedProject(issues);
    for (const issue of [...(shared ? issues.slice(0, 1) : []), ...moving]) {
      found.set(optionsKey(issue), { instanceId: issue.instanceId, project: issue.project });
    }
    return [...found];
  }, [issues, moving]);
  const loaded = useQueries({
    queries: projects.map(([, { instanceId, project }]) =>
      issueOptionsQuery(fixtures, instanceId, project)
    ),
    combine: optionsOfResults
  });
  const optionsByKey = useMemo(() => {
    const map = new Map<string, IssueOptions | undefined>();
    projects.forEach(([key], index) => map.set(key, loaded[index]));
    return map;
  }, [projects, loaded]);

  const stateOf = useCallback(
    (target: DropTarget): DropState => {
      const pending = moving.filter((issue) => !isInTarget(issue, target));
      if (pending.length === 0) return 'same';
      // States that are still loading are given the benefit of the doubt. The drop reads them again.
      const reachable = pending.some((issue) => {
        const options = optionsByKey.get(optionsKey(issue));
        return options === undefined || stateForDrop(issue, target, options) !== null;
      });
      return reachable ? 'ok' : 'blocked';
    },
    [moving, optionsByKey]
  );

  const refuse = useCallback((target: DropTarget) => {
    setRefused(target.id);
    window.clearTimeout(refusedTimer.current);
    refusedTimer.current = window.setTimeout(() => setRefused(null), REFUSED_MS);
  }, []);
  useEffect(() => () => window.clearTimeout(refusedTimer.current), []);

  const moveTo = useCallback(
    async (targets: Issue[], target: DropTarget) => {
      const pending = targets.filter((issue) => !isInTarget(issue, target));
      if (pending.length === 0) return true;
      // A drop can come before the states of a project are read, so they are asked for here.
      const options = new Map<string, IssueOptions | undefined>();
      for (const issue of pending) {
        const key = optionsKey(issue);
        if (options.has(key)) continue;
        options.set(
          key,
          await client
            .ensureQueryData(issueOptionsQuery(fixtures, issue.instanceId, issue.project))
            .catch(() => undefined)
        );
      }
      let moved = 0;
      for (const issue of pending) {
        const state = stateForDrop(issue, target, options.get(optionsKey(issue)));
        if (!state) continue;
        moved += 1;
        update.mutate({ issue, patch: { state: state.name }, change: stateChange(state) });
      }
      if (moved === 0) refuse(target);
      return moved > 0;
    },
    [client, fixtures, update, refuse]
  );

  const onDragStart = ({ active }: DragStartEvent) => {
    const key = String(active.id);
    setMovingKeys(selected.has(key) && selected.size > 1 ? [...selected] : [key]);
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    const keys = movingKeys.length > 0 ? movingKeys : [String(active.id)];
    setMovingKeys([]);
    const parent = over?.data.current?.parent as Issue | undefined;
    if (parent) {
      onReparent?.(
        keys.flatMap((key) => byKey.get(key) ?? []),
        parent
      );
      return;
    }
    const target = over?.data.current?.target as DropTarget | undefined;
    if (!target) return;
    void moveTo(
      keys.flatMap((key) => byKey.get(key) ?? []),
      target
    );
  };

  // The pointer shows what it holds, whatever it is over.
  const dragging = movingKeys.length > 0;
  useEffect(() => {
    if (!dragging) return;
    const before = document.body.style.cursor;
    document.body.style.cursor = 'grabbing';
    return () => {
      document.body.style.cursor = before;
    };
  }, [dragging]);

  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      const issue = byKey.get(String(active.id));
      return COPY.issues.board.pickedUp(issue?.title ?? '', movingKeys.length || 1);
    },
    onDragOver: ({ over }) => {
      const target = over?.data.current?.target as DropTarget | undefined;
      const parent = over?.data.current?.parent as Issue | undefined;
      if (parent) return COPY.issues.board.over(parent.key);
      return target ? COPY.issues.board.over(target.name) : undefined;
    },
    onDragEnd: ({ over }) => {
      const target = over?.data.current?.target as DropTarget | undefined;
      const parent = over?.data.current?.parent as Issue | undefined;
      if (parent) return COPY.issues.board.dropped(parent.key);
      return target ? COPY.issues.board.dropped(target.name) : COPY.issues.board.cancelled;
    },
    onDragCancel: () => COPY.issues.board.cancelled
  };

  const value = useMemo<DragState>(
    () => ({ moving, movingKeys: movingSet, stateOf, refused, moveTo }),
    [moving, movingSet, stateOf, refused, moveTo]
  );

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={detect}
      accessibility={{ announcements }}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setMovingKeys([])}
    >
      <DragContext.Provider value={value}>{children}</DragContext.Provider>
      <DragOverlay dropAnimation={reduce ? null : undefined} zIndex={60}>
        {moving.length > 0 ? renderOverlay(moving) : null}
      </DragOverlay>
    </DndContext>
  );
}

/** Make a card or row draggable. Spread `handle` on the element and give it the `ref`. */
export function useIssueDrag(issue: Issue, disabled = false) {
  const { movingKeys } = useStatusDrag();
  const key = issueKey(issue);
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: key, disabled });
  return { setNode: setNodeRef, handle: listeners, dragged: isDragging || movingKeys.has(key) };
}

/** Make an element a drop zone for one status. Gives the ref setter, then how it takes what is in hand. */
export function useStatusDrop(target: DropTarget) {
  const { moving, stateOf, refused } = useStatusDrag();
  const { setNodeRef, isOver } = useDroppable({ id: target.id, data: { target } });
  const holding = moving.length > 0;
  const state = holding ? stateOf(target) : 'ok';
  return [
    setNodeRef,
    {
      holding,
      state,
      over: isOver && state === 'ok',
      // A zone that cannot take the drop and is under the pointer.
      refusing: isOver && state === 'blocked',
      shaking: refused === target.id
    }
  ] as const;
}

/**
 * Make a row in the parent tree a drop zone for a new parent. Gives the ref setter, then whether a
 * row is in hand and whether it is over this one. The row in hand is not a zone for itself.
 */
export function useParentDrop(issue: Issue) {
  const { moving } = useStatusDrag();
  const key = issueKey(issue);
  const { setNodeRef, isOver } = useDroppable({ id: `parent:${key}`, data: { parent: issue } });
  const holding = moving.length > 0 && !moving.some((item) => issueKey(item) === key);
  return [setNodeRef, { holding, over: isOver && holding }] as const;
}
