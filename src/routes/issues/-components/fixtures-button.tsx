import { Button } from '@/components/ui/button';
import { useSetting } from '@/hooks/use-setting';

import { COPY } from '@/constants';

/** Turns the sample issues on or off. It only exists in development builds. */
export function FixturesButton() {
  const [on, setOn] = useSetting('issuesFixtures');
  if (!import.meta.env.DEV) return null;
  return (
    <Button variant='ghost' onClick={() => setOn(!on)}>
      {on ? COPY.issues.states.fixturesOff : COPY.issues.states.useFixtures}
    </Button>
  );
}
