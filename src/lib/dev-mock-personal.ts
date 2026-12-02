import type {
  NewPersonalItem,
  PersonalItem,
  PersonalPatch,
  PersonalScope
} from '@/lib/bindings.gen';
import { NOT_HANDLED } from '@/lib/dev-mock-checks';
import { FIXTURE_INSTANCE_ID } from '@/lib/issues-fixtures';

/**
 * Development only. Personal notes and todos in the `?fixtures` browser mode: an in-memory copy of
 * the table the core keeps in SQLite, with a few items on the sample request (`!311`), its branch,
 * the issue it names (`#1242`) and General. Open `/mr/9001/7777/311`, `/issues/9001/1242`,
 * `/local/1/changes` or `/todos`.
 */
const BRANCH = `${FIXTURE_INSTANCE_ID}:Shop/web:feat/1242-rate-limit`;
const REQUEST = `${FIXTURE_INSTANCE_ID}:7777:311`;
const ISSUE = `${FIXTURE_INSTANCE_ID}:1242`;

let nextId = 1;
const now = Date.now();

const make = (
  scopeKind: string,
  scopeKey: string,
  scopeLabel: string,
  kind: 'note' | 'todo',
  body: string,
  extra: Partial<PersonalItem> = {}
): PersonalItem => {
  const id = nextId++;
  return {
    id,
    scopeKind,
    scopeKey,
    scopeLabel,
    repoId: scopeKind === 'branch' ? 1 : null,
    kind,
    body,
    done: false,
    due: null,
    pinned: false,
    position: id,
    createdAt: now - (20 - id) * 3_600_000,
    updatedAt: now - (20 - id) * 3_600_000,
    doneAt: null,
    ...extra
  };
};

const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

let items: PersonalItem[] = [
  make(
    'request',
    REQUEST,
    '!311 Rate limit the public API (#1242)',
    'todo',
    'Check the limit for pro tokens',
    {
      pinned: true
    }
  ),
  make(
    'request',
    REQUEST,
    '!311 Rate limit the public API (#1242)',
    'todo',
    'Ask Ada about the 429 body',
    {
      due: today()
    }
  ),
  make(
    'request',
    REQUEST,
    '!311 Rate limit the public API (#1242)',
    'todo',
    'Re-run the load test',
    {
      done: true,
      doneAt: now - 3_600_000
    }
  ),
  make('branch', BRANCH, 'feat/1242-rate-limit', 'todo', 'Squash the fixup commits before pushing'),
  make(
    'branch',
    BRANCH,
    'feat/1242-rate-limit',
    'note',
    '## Plan\n\n- limit per token\n- **429** with `Retry-After`\n'
  ),
  make('issue', ISSUE, '#1242 Rate limit the public API', 'todo', 'Write the changelog entry', {
    due: '2026-11-20'
  }),
  make('general', '', '', 'todo', 'Book the review slot with the team')
];

const sameScope = (item: PersonalItem, scope: PersonalScope) =>
  item.scopeKind === scope.kind && item.scopeKey === scope.key;

const ordered = (list: PersonalItem[]) =>
  [...list].sort(
    (a, b) => Number(b.pinned) - Number(a.pinned) || a.position - b.position || a.id - b.id
  );

export function personalFixtures(command: string, args: Record<string, unknown>): unknown {
  switch (command) {
    case 'personal_list': {
      const scopes = args.scopes as PersonalScope[];
      return ordered(items.filter((item) => scopes.some((scope) => sameScope(item, scope))));
    }
    case 'personal_list_todos':
      return ordered(
        items.filter((item) => item.kind === 'todo' && (args.includeDone === true || !item.done))
      );
    case 'personal_open_count':
      return items.filter((item) => item.kind === 'todo' && !item.done).length;
    case 'personal_create': {
      const input = args.item as NewPersonalItem;
      const peers = items.filter(
        (item) => item.scopeKind === input.scopeKind && item.scopeKey === input.scopeKey
      );
      const created = make(
        input.scopeKind,
        input.scopeKey,
        input.scopeLabel,
        input.kind as 'note' | 'todo',
        input.body,
        {
          repoId: input.repoId,
          due: input.due || null,
          pinned: input.pinned,
          position: Math.max(-1, ...peers.map((item) => item.position)) + 1,
          createdAt: Date.now(),
          updatedAt: Date.now()
        }
      );
      items = [...items, created];
      return created;
    }
    case 'personal_update': {
      const patch = args.patch as PersonalPatch;
      const at = items.findIndex((item) => item.id === args.id);
      if (at === -1) throw { code: 'notFound', message: 'personal item' };
      const current = items[at];
      const next: PersonalItem = {
        ...current,
        body: patch.body ?? current.body,
        done: patch.done ?? current.done,
        doneAt: patch.done === null ? current.doneAt : patch.done ? Date.now() : null,
        due: patch.due === null ? current.due : patch.due || null,
        pinned: patch.pinned ?? current.pinned,
        scopeKind: patch.scope?.kind ?? current.scopeKind,
        scopeKey: patch.scope?.key ?? current.scopeKey,
        scopeLabel: patch.scopeLabel ?? current.scopeLabel,
        updatedAt: Date.now()
      };
      items = items.map((item, index) => (index === at ? next : item));
      return next;
    }
    case 'personal_delete':
      items = items.filter((item) => item.id !== args.id);
      return null;
    case 'personal_reorder': {
      const ids = args.ids as number[];
      items = items.map((item) =>
        ids.includes(item.id) ? { ...item, position: ids.indexOf(item.id) } : item
      );
      return null;
    }
    case 'personal_search': {
      const words = String(args.query).toLowerCase().split(/\s+/).filter(Boolean);
      return items.filter((item) =>
        words.every((word) => `${item.body} ${item.scopeLabel}`.toLowerCase().includes(word))
      );
    }
    case 'personal_export':
      return items
        .map((item) =>
          item.kind === 'todo' ? `- [${item.done ? 'x' : ' '}] ${item.body}` : item.body
        )
        .join('\n');
    case 'personal_repo_origin':
      return { instanceId: FIXTURE_INSTANCE_ID, projectPath: 'Shop/web' };
    default:
      return NOT_HANDLED;
  }
}
