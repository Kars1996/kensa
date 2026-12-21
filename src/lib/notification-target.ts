export type MergeRequestIds = { instanceId: number; projectId: number; iid: number };

/** What a notification carries so a click can open its request. */
export function notificationExtra(ids: MergeRequestIds) {
  return { mr: { instanceId: ids.instanceId, projectId: ids.projectId, iid: ids.iid } };
}

/** The request a clicked notification is about. Null for notifications that point nowhere. */
export function notificationTarget(extra: unknown): MergeRequestIds | null {
  if (typeof extra !== 'object' || extra === null) return null;
  const mr = (extra as { mr?: Partial<Record<keyof MergeRequestIds, unknown>> }).mr;
  if (!mr) return null;
  const { instanceId, projectId, iid } = mr;
  if (
    !Number.isInteger(instanceId) ||
    !Number.isInteger(projectId) ||
    !Number.isInteger(iid) ||
    (iid as number) <= 0
  ) {
    return null;
  }
  return { instanceId, projectId, iid } as MergeRequestIds;
}
