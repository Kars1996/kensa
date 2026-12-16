import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

import { useSetting } from '@/hooks/use-setting';
import { formatAge, formatBytes } from '@/lib/format';
import { cacheSizeQuery, instancesQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { setDryRun } from '@/routes/onboarding/-components/dry-run';

import { COPY } from '@/constants';

import { useSyncState } from './sync-panel';
import { useFps } from './use-fps';

type ChipProps = {
  children: React.ReactNode;
  tone?: 'muted' | 'good' | 'bad';
  active?: boolean;
  onClick?: () => void;
};

const TONE = { muted: 'text-foreground-muted', good: 'text-positive', bad: 'text-negative' };

export function Chip({ children, tone = 'muted', active, onClick }: ChipProps) {
  const className = cn(
    'inline-flex h-[22px] items-center gap-1.5 rounded-md px-2 font-mono text-[11.5px] whitespace-nowrap transition-colors',
    TONE[tone],
    onClick && 'hover:bg-surface-2',
    active && 'bg-surface-3 ring-1 ring-line'
  );
  return onClick ? (
    <button type='button' onClick={onClick} className={className}>
      {children}
    </button>
  ) : (
    <span className={className}>{children}</span>
  );
}

/** The frame rate. It owns its state, so a new number renders only this chip. */
export function SyncChip({ onClick }: { onClick: () => void }) {
  const sync = useSyncState();
  const { data: instances = [] } = useQuery(instancesQuery);
  const failed = sync.errors.length > 0;
  const state =
    instances.length === 0
      ? 'no host'
      : sync.running
        ? 'syncing'
        : failed
          ? 'failed'
          : sync.at === null
            ? 'waiting'
            : `idle · ${formatAge(sync.at / 1000)}`;
  const dot = failed
    ? 'bg-negative'
    : sync.running
      ? 'bg-warning'
      : instances.length === 0
        ? 'bg-foreground-subtle'
        : 'bg-positive';
  return (
    <Chip onClick={onClick}>
      <span className={cn('size-1.5 rounded-full', dot)} />
      sync {state}
    </Chip>
  );
}

export function CacheChip({ onClick }: { onClick: () => void }) {
  const { data } = useQuery(cacheSizeQuery);
  const size = data ?? 0;
  return <Chip onClick={onClick}>cache {formatBytes(size)}</Chip>;
}

export function FpsChip({ onClick }: { onClick: () => void }) {
  const fps = useFps();
  return (
    <Chip tone={fps >= 55 ? 'good' : 'bad'} onClick={onClick}>
      {COPY.devToolbar.diffIdle} · {fps} fps
    </Chip>
  );
}

/** Debug builds: jump straight into onboarding to try it. It finishes like the real thing. */
export function OnboardingChip() {
  const navigate = useNavigate();
  return (
    <Chip
      onClick={() => {
        // Try it without changing anything: no host, no repo, no setting is saved.
        setDryRun(true);
        void navigate({ to: '/onboarding' });
      }}
    >
      {COPY.onboarding.devFlag}
    </Chip>
  );
}

/** Debug builds: answer the Issues screens with made-up issues instead of asking the host. */
export function IssuesFixturesChip() {
  const [on, setOn] = useSetting('issuesFixtures');
  return (
    <Chip active={on} onClick={() => setOn(!on)}>
      {COPY.issues.fixtures.label}
    </Chip>
  );
}

export function Divider() {
  return <span className='mx-0.75 h-3 w-px bg-surface-3' />;
}
