import type { DeletedIssue } from '@/lib/bindings.gen';
import {
  DAY,
  FIXTURE_INSTANCE_ID,
  type Fixture,
  ME,
  PROJECTS,
  fieldsFor,
  rows,
  textsFor
} from '@/lib/issues-fixtures/data';
import { fail } from '@/lib/issues-fixtures/issues';
import { clone, failDelete, wait } from '@/lib/issues-fixtures/util';

/** The recycle bin. The first two were deleted before, so the Recently deleted view has rows. */
const bin: Array<{ meta: DeletedIssue; fixture: Fixture | null }> = [
  {
    fixture: null,
    meta: {
      instanceId: FIXTURE_INSTANCE_ID,
      project: PROJECTS[0],
      id: 1111,
      key: '#1111',
      title: 'Old export crashes on empty rows',
      kind: 'Bug',
      deletedBy: ME.name,
      deletedAt: new Date(Date.now() - 2 * DAY).toISOString()
    }
  },
  {
    fixture: null,
    meta: {
      instanceId: FIXTURE_INSTANCE_ID,
      project: PROJECTS[1],
      id: 1112,
      key: '#1112',
      title: 'Spike: try the new queue',
      kind: 'Task',
      deletedBy: 'Ana Okafor',
      deletedAt: new Date(Date.now() - 5 * DAY).toISOString()
    }
  }
];

export function fixtureDelete(id: number, destroy: boolean) {
  if (failDelete()) return fail(400);
  const all = rows();
  const at = all.findIndex((item) => item.issue.id === id);
  if (at < 0) throw { code: 'notFound', message: `issue ${id}` };
  const [row] = all.splice(at, 1);
  for (const other of all) if (other.issue.parentId === id) other.issue.parentId = null;
  if (!destroy) {
    bin.unshift({
      fixture: row,
      meta: {
        instanceId: FIXTURE_INSTANCE_ID,
        project: row.issue.project,
        id,
        key: row.issue.key,
        title: row.issue.title,
        kind: row.issue.kind,
        deletedBy: ME.name,
        deletedAt: new Date().toISOString()
      }
    });
  }
  return wait(null, 260);
}

export function fixtureDestroy(id: number) {
  const at = bin.findIndex((item) => item.meta.id === id);
  if (at >= 0) bin.splice(at, 1);
  return wait(null, 200);
}

export function fixtureRestore(id: number) {
  const at = bin.findIndex((item) => item.meta.id === id);
  if (at < 0) throw { code: 'notFound', message: `issue ${id}` };
  const [entry] = bin.splice(at, 1);
  const row = entry.fixture ?? {
    issue: {
      ...rows()[0].issue,
      id,
      key: entry.meta.key,
      title: entry.meta.title,
      kind: entry.meta.kind,
      project: entry.meta.project,
      parentId: null,
      linkedRequests: 0,
      requestIds: [],
      requestState: 'none' as const
    },
    description: '',
    texts: textsFor(entry.meta.kind),
    fields: fieldsFor(entry.meta.kind),
    links: [],
    comments: [],
    events: []
  };
  rows().unshift(row);
  return wait(clone(row.issue), 260);
}

export const fixtureListDeleted = () => wait(clone(bin.map((item) => item.meta)), 200);
