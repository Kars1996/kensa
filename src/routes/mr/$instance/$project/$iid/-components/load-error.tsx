import { useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import { openUrl } from '@tauri-apps/plugin-opener';
import { FaCheck, FaExclamationTriangle, FaRedo } from 'react-icons/fa';

import { Button } from '@/components/ui/button';
import { useInboxRows } from '@/hooks/use-focus';
import { useRefMark } from '@/hooks/use-ref-mark';
import { openDevTab } from '@/lib/dev-link';
import { hostOf, hostTitle } from '@/lib/hosts';
import { describeError } from '@/lib/ipc';
import { asArray } from '@/lib/issue-cache';
import { classifyFailure, failureDetails } from '@/lib/load-error';
import { instancesQuery } from '@/lib/queries';

import { COPY } from '@/constants';

const copy = COPY.mr.loadError;

type ErrorProps = {
  error: unknown;
  instanceId: number;
  projectId: number;
  iid: number;
  retrying: boolean;
  onRetry: () => void;
};

/**
 * The page of a request that did not load. It says what failed instead of a fixed sentence: the
 * host, the request, the HTTP status and the reason the core gave, with the ways out.
 */
export function LoadError({ error, instanceId, projectId, iid, retrying, onRetry }: ErrorProps) {
  const [copied, setCopied] = useState(false);
  const refMark = useRefMark();
  const { data: instances = [] } = useQuery(instancesQuery);
  const { data: rows } = useInboxRows();
  const instance = instances.find((item) => item.id === instanceId);
  const host = hostOf(instance);
  const known = asArray<{ instanceId: number; projectId: number; iid: number; webUrl: string }>(
    rows
  ).find((row) => row.instanceId === instanceId && row.projectId === projectId && row.iid === iid);
  const webUrl = known?.webUrl ?? null;
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  const failure = classifyFailure(describeError(error), code);
  const request = `${refMark(instanceId, iid)} · project ${projectId}`;
  const details = failureDetails({
    failure,
    host: host.label,
    address: instance ? hostTitle(instance) : '',
    request,
    webUrl
  });
  const copyDetails = () => {
    void navigator.clipboard.writeText(details);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className='grid min-h-0 flex-1 place-items-start overflow-y-auto px-6 py-10'>
      <div
        role='alert'
        className='surface-card mx-auto flex w-full max-w-[640px] flex-col gap-4 rounded-[14px] p-6'
      >
        <div className='flex items-start gap-3'>
          <span className='mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-negative/12 text-negative'>
            <FaExclamationTriangle size={14} />
          </span>
          <div className='min-w-0'>
            <h1 className='text-[16px] font-semibold'>{copy.title}</h1>
            <p className='mt-0.5 text-[13px] text-foreground-muted'>{copy.lead}</p>
          </div>
        </div>
        <dl className='grid grid-cols-[110px_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-[10px] bg-well p-3 text-[13px] ring-1 ring-line-subtle'>
          <dt className='text-foreground-subtle'>{copy.host}</dt>
          <dd>{instance ? hostTitle(instance) : host.label}</dd>
          <dt className='text-foreground-subtle'>{copy.request}</dt>
          <dd className='font-mono text-[12.5px]'>{request}</dd>
          <dt className='text-foreground-subtle'>{copy.status}</dt>
          <dd className='font-mono text-[12.5px]'>{failure.status ?? '—'}</dd>
          <dt className='text-foreground-subtle'>{copy.reason}</dt>
          <dd className='break-words'>{failure.reason || copy.noReason}</dd>
        </dl>
        <p className='text-[13px] text-foreground-muted'>{copy.hints[failure.kind]}</p>
        <div className='flex flex-wrap items-center gap-2'>
          <Button size='sm' disabled={retrying} onClick={onRetry}>
            <FaRedo size={10} className={retrying ? 'animate-spin' : undefined} />
            {retrying ? copy.retrying : copy.retry}
          </Button>
          <Button variant='secondary' size='sm' onClick={copyDetails}>
            {copied ? <FaCheck size={10} className='text-positive' /> : null}
            {copied ? copy.copied : copy.copy}
          </Button>
          {webUrl && (
            <Button variant='secondary' size='sm' onClick={() => void openUrl(webUrl)}>
              {copy.openWeb}
            </Button>
          )}
          {import.meta.env.DEV && (
            <Button variant='ghost' size='sm' onClick={() => openDevTab('network')}>
              {copy.networkLog}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

type WarningProps = {
  warnings: string[];
  retrying: boolean;
  onRetry: () => void;
};

/** A quiet line above the request when a secondary part of it, such as approvals, did not load. */
export function LoadWarnings({ warnings, retrying, onRetry }: WarningProps) {
  const [shown, setShown] = useState(false);
  if (warnings.length === 0) return null;
  const warn = COPY.mr.warnings;
  return (
    <div className='rounded-[10px] bg-warning/8 px-3 py-2 text-[13px] text-foreground-muted ring-1 ring-warning/20'>
      <div className='flex items-center gap-2'>
        <FaExclamationTriangle size={11} className='shrink-0 text-warning' />
        <span className='min-w-0 flex-1'>
          {warn.banner}
          <span className='text-foreground-subtle'> · </span>
          <button
            type='button'
            disabled={retrying}
            onClick={onRetry}
            className='text-foreground underline-offset-2 hover:underline disabled:opacity-60'
          >
            {warn.retry}
          </button>
        </span>
        <button
          type='button'
          aria-expanded={shown}
          onClick={() => setShown((value) => !value)}
          className='text-xs text-foreground-subtle hover:text-foreground'
        >
          {shown ? warn.hide : warn.show}
        </button>
      </div>
      {shown && (
        <ul className='mt-2 flex flex-col gap-1 font-mono text-[11.5px] leading-[17px] break-words text-foreground-subtle'>
          {warnings.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
