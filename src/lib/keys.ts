/** The key of a merge or pull request across every host, such as a row in a list or a cache entry. */
export function mrKeyOf(ids: { instanceId: number; projectId: number; iid: number }) {
  return `${ids.instanceId}:${ids.projectId}:${ids.iid}`;
}

/** The key of an issue across every host. */
export function issueKey(ids: { instanceId: number; id: number }) {
  return `${ids.instanceId}:${ids.id}`;
}
