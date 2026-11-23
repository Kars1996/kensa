import { Segmented } from '@/components/global/segmented';
import { useFocus } from '@/hooks/use-focus';

import { COPY } from '@/constants';

/**
 * Switch the list between every account and one account on its own. It sits in the page header and
 * shares its choice with the sidebar switcher. It only shows with two or more accounts.
 */
export function FocusSwitch() {
  const { focus, instances, setFocus } = useFocus();
  if (instances.length < 2) return null;
  return (
    <Segmented
      value={String(focus)}
      options={[
        { value: '0', label: COPY.focus.everything },
        ...instances.map((instance) => ({
          value: String(instance.id),
          label:
            instance.kind === 'github' ? 'GitHub' : instance.baseUrl.replace(/^https?:\/\//, ''),
          title: `@${instance.username}`
        }))
      ]}
      onChange={(value) => setFocus(Number(value))}
    />
  );
}
