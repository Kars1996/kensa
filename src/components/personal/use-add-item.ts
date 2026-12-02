import { useState } from 'react';

import { useSetting } from '@/hooks/use-setting';
import type { PersonalItem } from '@/lib/bindings.gen';
import { GENERAL, scopeId, scopeLabel, type Scope, type ScopeRef } from '@/lib/personal-model';
import { usePersonalActions } from '@/lib/personal-queries';

export type AddContext = {
  /** The place being viewed first, then the places that relate to it. Empty on a page with no place. */
  refs: ScopeRef[];
  /** Keep new items on General unless another place is chosen. For the page of all todos. */
  general?: boolean;
  /** A readable name of the first place, saved with each item so a list can name it offline. */
  label: string;
  /** The local repo of a branch place. */
  repoId?: number;
};

/**
 * Creating an item from a place. The item goes to the place being viewed unless the user chose
 * another, or set General as their default. `chosen` stays until the place changes.
 */
export function useAddItem(context: AddContext) {
  const [defaultScope] = useSetting('personalDefaultScope');
  const { create } = usePersonalActions();
  const [picked, setPicked] = useState<{ from: string; scope: Scope } | null>(null);
  const here = context.refs[0];
  const hereId = here ? scopeId(here) : '';
  const fallback: Scope = context.general || defaultScope === 'general' || !here ? GENERAL : here;
  // A choice belongs to the place it was made on. Moving to another page starts over.
  const target = picked && picked.from === hereId ? picked.scope : fallback;

  const add = (kind: 'todo' | 'note', body: string, due: string | null = null) => {
    const isHere = here && scopeId(target) === scopeId(here);
    return create.mutateAsync({
      scopeKind: target.kind,
      scopeKey: target.key,
      scopeLabel: target.kind === 'general' ? '' : isHere ? context.label : scopeLabel(target),
      repoId: target.kind === 'branch' ? (context.repoId ?? null) : null,
      kind,
      body,
      due,
      pinned: false
    }) as Promise<PersonalItem>;
  };

  return {
    target,
    setTarget: (scope: Scope) => setPicked({ from: hereId, scope }),
    add,
    pending: create.isPending
  };
}
