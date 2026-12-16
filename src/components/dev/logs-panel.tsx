import { useQuery } from '@tanstack/react-query';

import { type LogEntry } from '@/lib/ipc';
import { devLogsQuery } from '@/lib/queries';

import { COPY } from '@/constants';

import { formatClock } from './network-panel';

function LogRow({ entry }: { entry: LogEntry }) {
  return (
    <div className='border-b border-line-subtle px-3 py-1 font-mono text-[11.5px] leading-[18px]'>
      <div className='flex items-center gap-2.5'>
        <span className='text-foreground-subtle'>{formatClock(entry.at ?? 0)}</span>
        <span className={entry.ok ? 'text-positive' : 'text-negative'}>
          {entry.ok ? 'ok' : 'fail'}
        </span>
        <span className='min-w-0 flex-1 truncate text-foreground'>{entry.command}</span>
        <span className='text-foreground-muted tabular-nums'>
          {Math.round(entry.durationMs ?? 0)} ms
        </span>
      </div>
      {entry.detail && (
        <div className='pl-[88px] whitespace-pre-wrap text-negative'>{entry.detail}</div>
      )}
    </div>
  );
}

export function LogsTable() {
  const { data: logs = [] } = useQuery(devLogsQuery);
  if (logs.length === 0) {
    return <p className='p-4 text-xs text-foreground-subtle'>{COPY.devToolbar.empty.logs}</p>;
  }
  // Newest first, so fresh lines are in view without scrolling.
  return (
    <div className='min-h-0 flex-1 overflow-y-auto'>
      {[...logs].reverse().map((entry) => (
        <LogRow key={entry.id} entry={entry} />
      ))}
    </div>
  );
}
