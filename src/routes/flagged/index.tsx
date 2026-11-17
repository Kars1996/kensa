import { createFileRoute } from '@tanstack/react-router';

import { FlagBadge } from '@/components/global/flag-badge';
import { MrListPage } from '@/components/global/mr-list-page';
import { flaggedKey, useFlagged } from '@/hooks/use-flagged';

import { COPY } from '@/constants';

export const Route = createFileRoute('/flagged/')({ component: Page });

function Page() {
  const flagged = useFlagged();
  return (
    <MrListPage
      title={COPY.sidebar.flagged}
      pick={(row) => flagged.has(flaggedKey(row))}
      badgesFor={(row) =>
        flagged
          .get(flaggedKey(row))
          ?.map((flag) => (
            <FlagBadge
              key={flag.rule.id}
              name={flag.rule.name}
              severity={flag.rule.severity}
              tip={flag.files.slice(0, 6).join('\n') || undefined}
            />
          ))
      }
    />
  );
}
