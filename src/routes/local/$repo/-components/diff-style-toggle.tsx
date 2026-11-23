import { Segmented } from '@/components/global/segmented';
import { useSetting } from '@/hooks/use-setting';

import { COPY } from '@/constants';

/** It switches every diff between one column and two. */
export function DiffStyleToggle() {
  const [diffStyle, setDiffStyle] = useSetting('diffStyle');
  return (
    <Segmented
      value={diffStyle}
      onChange={setDiffStyle}
      options={[
        { value: 'unified', label: COPY.settings.diff.unified },
        { value: 'split', label: COPY.settings.diff.split }
      ]}
    />
  );
}
