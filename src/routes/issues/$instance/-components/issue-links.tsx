import { useNavigate } from '@tanstack/react-router';
import { openUrl } from '@tauri-apps/plugin-opener';
import { FaCodeBranch } from 'react-icons/fa';

import { Card } from '@/components/global/card';
import type { Issue, LinkedRequest } from '@/lib/bindings.gen';
import { hostOf } from '@/lib/hosts';
import { useIssueInstances } from '@/lib/issues-queries';

import { COPY } from '@/constants';

import { PersonAvatar } from '../../-components/issue-chips';
import { StatusIcon } from '../../-components/issue-icons';

const ROW =
  'flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left text-[13.5px] transition-colors hover:bg-white/5';

/** The issues under this one, with how many are done. Each opens its own page. */
export function SubIssues({ children: issues }: { children: Issue[] }) {
  const copy = COPY.issues.detail;
  const navigate = useNavigate();
  if (issues.length === 0) return null;
  const done = issues.filter((issue) => issue.category === 'done').length;
  return (
    <Card
      title={copy.subIssues}
      meta={copy.subIssuesDone(done, issues.length)}
      bodyClassName='p-1.5'
      action={
        <span
          role='progressbar'
          aria-valuemin={0}
          aria-valuemax={issues.length}
          aria-valuenow={done}
          className='h-1.5 w-20 overflow-hidden rounded-full bg-white/8'
        >
          <span
            className='block h-full rounded-full bg-positive transition-[width] duration-300'
            style={{ width: `${(done / issues.length) * 100}%` }}
          />
        </span>
      }
    >
      <ul>
        {issues.map((issue) => (
          <li key={issue.id}>
            <button
              type='button'
              className={ROW}
              onClick={() =>
                void navigate({
                  to: '/issues/$instance/$id',
                  params: { instance: String(issue.instanceId), id: String(issue.id) }
                })
              }
            >
              <StatusIcon category={issue.category} />
              <span className='w-14 shrink-0 font-mono text-xs text-foreground-subtle'>
                {issue.key}
              </span>
              <span className='min-w-0 flex-1 truncate'>{issue.title}</span>
              <PersonAvatar person={issue.assignee} instanceId={issue.instanceId} size={20} />
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Pull requests linked to the issue. One Kensa knows opens its own review page. */
export function LinkedRequests({ requests }: { requests: LinkedRequest[] }) {
  const copy = COPY.issues.detail;
  const navigate = useNavigate();
  const { instances } = useIssueInstances();
  if (requests.length === 0) return null;
  const open = (request: LinkedRequest) => {
    if (request.instanceId !== 0) {
      void navigate({
        to: '/mr/$instance/$project/$iid',
        params: {
          instance: String(request.instanceId),
          project: String(request.projectId),
          iid: String(request.iid)
        }
      });
    } else {
      void openUrl(request.webUrl);
    }
  };
  const mark = (request: LinkedRequest) =>
    hostOf(instances.find((instance) => instance.id === request.instanceId)).mark;
  return (
    <Card title={copy.requests} meta={String(requests.length)} bodyClassName='p-1.5'>
      <ul>
        {requests.map((request) => (
          <li key={`${request.instanceId}:${request.projectId}:${request.iid}:${request.webUrl}`}>
            <button type='button' className={ROW} onClick={() => open(request)}>
              <FaCodeBranch size={12} className='text-foreground-subtle' />
              <span className='w-14 shrink-0 font-mono text-xs text-foreground-subtle'>
                {mark(request)}
                {request.iid}
              </span>
              <span className='min-w-0 flex-1 truncate'>{request.title}</span>
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
