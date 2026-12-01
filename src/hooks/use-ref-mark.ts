import { useCallback } from 'react';

import { useQuery } from '@tanstack/react-query';

import { hostOf } from '@/lib/hosts';
import { instancesQuery } from '@/lib/queries';

/** The number of a request as its host writes it: `#12` on GitHub, `!12` on GitLab. */
export function useRefMark() {
  const { data: instances = [] } = useQuery(instancesQuery);
  return useCallback(
    (instanceId: number, iid: number) =>
      `${hostOf(instances.find((instance) => instance.id === instanceId)).mark}${iid}`,
    [instances]
  );
}
