import { createContext, useContext, type MouseEvent } from 'react';

import { useNavigate } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';
import { FaCircle } from 'react-icons/fa';
import { FaCodePullRequest } from 'react-icons/fa6';

import { RichTooltip } from '@/components/ui/tooltip';
import type { Issue, RequestState } from '@/lib/bindings.gen';
import { useIssueDisplay } from '@/lib/issues-display';
import { requestKey, type KnownRequest } from '@/lib/issues-requests';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

/** What the list knows about pull requests, and the action that reads the rest from the host. */
export type RequestsApi = {
  known: Map<string, KnownRequest>;
  load: (rows: Issue[]) => Promise<void>;
  loading: boolean;
};

export const RequestsContext = createContext<RequestsApi | null>(null);

/** The colour of a state: open is the text colour, merged is purple, anything else is quiet. */
export const REQUEST_TONE: Record<RequestState, string> = {
  none: 'text-foreground-subtle',
  unknown: 'text-foreground-subtle',
  open: 'text-foreground',
  merged: 'text-merged',
  closed: 'text-foreground-subtle'
};

const ORDER: RequestState[] = ['open', 'merged', 'closed'];

/** Open a pull request in Kensa. A request with no place in Kensa opens on the web. */
export function useOpenRequest() {
  const navigate = useNavigate();
  return (request: Pick<KnownRequest, 'instanceId' | 'projectId' | 'iid' | 'webUrl'>) => {
    if (request.instanceId !== 0 && request.projectId !== 0) {
      void navigate({
        to: '/mr/$instance/$project/$iid',
        params: {
          instance: String(request.instanceId),
          project: String(request.projectId),
          iid: String(request.iid)
        }
      });
    } else if (request.webUrl) {
      void openUrl(request.webUrl);
    }
  };
}

/** A state as a small pill with a dot, for the tip and the pull request card. */
export function StatePill({ state, draft }: { state: RequestState; draft?: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex h-[18px] items-center gap-1 rounded-full bg-white/8 px-1.5 text-[11px]',
        REQUEST_TONE[state]
      )}
    >
      <FaCircle size={5} aria-hidden />
      {draft && state === 'open'
        ? COPY.issues.requests.draft
        : COPY.issues.requests.stateLabel(state)}
    </span>
  );
}

/** The tip of a chip: each request with its title, repository, state and author. */
function RequestList({
  issue,
  entries,
  api,
  open
}: {
  issue: Issue;
  entries: Array<KnownRequest | number>;
  api: RequestsApi | null;
  open: (request: KnownRequest) => void;
}) {
  const copy = COPY.issues.requests;
  const hasUnknown = entries.some((entry) => typeof entry === 'number');
  return (
    <div className='flex w-72 max-w-full flex-col gap-1'>
      {entries.map((entry) =>
        typeof entry === 'number' ? (
          <p key={entry} className='px-1 py-0.5 text-xs text-foreground-subtle'>
            {copy.notLoaded(entry)}
          </p>
        ) : (
          <button
            key={entry.iid}
            type='button'
            onClick={(event) => {
              event.stopPropagation();
              open(entry);
            }}
            className='flex flex-col gap-0.5 rounded-md px-1 py-1 text-left outline-none hover:bg-white/8 focus-visible:bg-white/8'
          >
            <span className='flex items-center gap-2'>
              <span className='font-mono text-[11px] text-foreground-subtle'>!{entry.iid}</span>
              <span className='min-w-0 flex-1 truncate text-[12.5px]'>{entry.title}</span>
              <StatePill state={entry.state} draft={entry.draft} />
            </span>
            <span className='truncate text-[11.5px] text-foreground-subtle'>
              {entry.repo}
              {entry.author ? ` · ${copy.by(entry.author)}` : ''}
            </span>
          </button>
        )
      )}
      {hasUnknown && api && (
        <button
          type='button'
          disabled={api.loading}
          onClick={(event) => {
            event.stopPropagation();
            void api.load([issue]);
          }}
          className='mt-0.5 rounded-md px-1 py-1 text-left text-xs text-foreground-muted outline-none hover:bg-white/8 hover:text-foreground'
        >
          {api.loading ? copy.loading : copy.loadStatus}
        </button>
      )}
    </div>
  );
}

/**
 * The pull requests of an issue as a git glyph and a count. Its colour is the state of the most
 * relevant request. A tip lists them, and a click opens the best known one in Kensa. When none is
 * known yet, the click reads their status from the host. `requests` replaces what the list knows,
 * for a page that has read them already.
 */
export function RequestChip({
  issue,
  requests,
  className
}: {
  issue: Issue;
  requests?: KnownRequest[];
  className?: string;
}) {
  const { shows } = useIssueDisplay();
  const api = useContext(RequestsContext);
  const open = useOpenRequest();
  if (!shows('pullRequests') || issue.linkedRequests === 0) return null;

  const entries: Array<KnownRequest | number> = issue.requestIds.map(
    (iid) =>
      requests?.find((item) => item.iid === iid) ??
      api?.known.get(requestKey(issue.instanceId, iid)) ??
      iid
  );
  const known = entries.filter((entry): entry is KnownRequest => typeof entry !== 'number');
  const best = [...known].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state))[0];
  const label = COPY.issues.requests.count(issue.linkedRequests);
  const click = (event: MouseEvent) => {
    event.stopPropagation();
    if (best) open(best);
    else if (api) void api.load([issue]);
  };
  return (
    <RichTooltip
      side='bottom'
      align='start'
      trigger={
        <button
          type='button'
          tabIndex={-1}
          aria-label={`${label}: ${COPY.issues.requests.stateLabel(issue.requestState)}`}
          onClick={click}
          className={cn(
            'inline-flex h-5 shrink-0 items-center gap-1 rounded-md px-1 text-[11.5px] tabular-nums transition-colors hover:bg-white/8',
            REQUEST_TONE[issue.requestState],
            className
          )}
        >
          <FaCodePullRequest size={10} />
          {issue.linkedRequests}
        </button>
      }
    >
      <RequestList issue={issue} entries={entries} api={api} open={open} />
    </RichTooltip>
  );
}
