import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';

import { useSetting } from '@/hooks/use-setting';
import { commands } from '@/lib/ipc';
import { markAllRead, sendTest, setUnreadCount, unreadKeys } from '@/lib/notify';
import { previewUpdate } from '@/lib/updater';
import { cn } from '@/lib/utils';
import { setDryRun } from '@/routes/onboarding/-components/dry-run';

import { COPY } from '@/constants';

const copy = COPY.devToolbar.flagsPanel;

function Button({
  children,
  onClick,
  tone
}: {
  children: React.ReactNode;
  onClick: () => void;
  tone?: 'danger';
}) {
  return (
    <button
      type='button'
      onClick={onClick}
      className={cn(
        'h-6.5 rounded-md bg-secondary px-2.5 text-[12px] transition-colors hover:bg-secondary-hover',
        tone === 'danger' && 'text-negative'
      )}
    >
      {children}
    </button>
  );
}

function Group({
  title,
  hint,
  children
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <p className='mb-0.5 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
        {title}
      </p>
      {hint && <p className='mb-2 text-xs text-foreground-subtle'>{hint}</p>}
      <div className='flex flex-wrap gap-1.5'>{children}</div>
    </section>
  );
}

/**
 * Debug switches. Send a test notification of each kind, put the app in a given unread state to
 * see the sidebar dots and the taskbar icon, or preview onboarding without changing anything.
 */
export function FlagsPanel() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [unread] = useSetting('unread');
  const count = unread.length;

  return (
    <div className='grid min-h-0 flex-1 grid-cols-3 gap-5 overflow-y-auto p-3'>
      <Group title={copy.notify} hint={copy.notifyHint}>
        <Button onClick={() => void sendTest(queryClient, 'review')}>{copy.review}</Button>
        <Button onClick={() => void sendTest(queryClient, 'mention')}>{copy.mention}</Button>
        <Button onClick={() => void sendTest(queryClient, 'comments')}>{copy.comments}</Button>
        <Button onClick={() => void sendTest(queryClient, 'batch')}>{copy.batch}</Button>
      </Group>
      <Group title={copy.state} hint={copy.stateHint(count, unreadKeys(queryClient).length)}>
        {[1, 3, 12].map((amount) => (
          <Button key={amount} onClick={() => setUnreadCount(queryClient, amount)}>
            {copy.setUnread(amount)}
          </Button>
        ))}
        <Button onClick={() => markAllRead(queryClient)} tone='danger'>
          {copy.clear}
        </Button>
        <Button onClick={() => void commands.setAttention(true, 1).catch(() => undefined)}>
          {copy.dotOn}
        </Button>
        <Button onClick={() => void commands.setAttention(false, 0).catch(() => undefined)}>
          {copy.dotOff}
        </Button>
      </Group>
      <Group title={copy.updates} hint={copy.updatesHint}>
        <Button onClick={previewUpdate}>{copy.previewUpdate}</Button>
      </Group>
      <Group title={copy.setup} hint={copy.setupHint}>
        <Button
          onClick={() => {
            setDryRun(true);
            void navigate({ to: '/onboarding' });
          }}
        >
          {copy.onboarding}
        </Button>
      </Group>
    </div>
  );
}
