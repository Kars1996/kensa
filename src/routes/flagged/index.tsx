import { createFileRoute } from '@tanstack/react-router';

import { FlagBadge } from '@/components/global/flag-badge';
import { MrListPage } from '@/components/global/mr-list-page';
import { useFlagged } from '@/hooks/use-flagged';
import { mrKeyOf } from '@/lib/keys';

import { COPY } from '@/constants';

export const Route = createFileRoute('/flagged/')({ component: Page });

function Page() {
  const flagged = useFlagged();
  return (
    <MrListPage
      title={COPY.sidebar.flagged}
      pick={(row) => flagged.has(mrKeyOf(row))}
      badgesFor={(row) =>
        flagged
          .get(mrKeyOf(row))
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
