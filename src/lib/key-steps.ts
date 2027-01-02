/** The presses of a shortcut: `g>i` is G, then I. A `>` at the end is the key itself. */
export const stepsOf = (keys: string): string[] => keys.split(/>(?=.)/);

/** Two shortcuts clash when they are the same, or when one is the first press of the other. */
export function keysClash(first: string, second: string): boolean {
  const one = stepsOf(first);
  const two = stepsOf(second);
  return one[0] === two[0] && (one.length !== two.length || first === second);
}

type Outcome<Id> = { run: Id } | { wait: string } | null;

/** What a press does, given the first press that still waits. `null` when it is not ours. */
export function pressKey<Id>(
  bindings: Array<{ id: Id; keys: string }>,
  waiting: string | null,
  press: string
): Outcome<Id> {
  const steps = bindings.map(({ id, keys }) => ({ id, steps: stepsOf(keys) }));
  const hit = steps.find(({ steps: [first, second] }) =>
    waiting ? first === waiting && second === press : second === undefined && first === press
  );
  if (hit) return { run: hit.id };
  const starts = steps.some(({ steps: [first, second] }) => first === press && second);
  return starts ? { wait: press } : null;
}
