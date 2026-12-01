import { useState } from 'react';

import { openUrl } from '@tauri-apps/plugin-opener';
import { FaCheck, FaExclamationTriangle } from 'react-icons/fa';

import { CloneDialog } from '@/components/global/clone-dialog';
import { Button } from '@/components/ui/button';
import { hostOf } from '@/lib/hosts';
import type { AppError, Instance } from '@/lib/ipc';
import { describeError } from '@/lib/ipc';

import { CONFLICT_COPY } from '@/constants';

const copy = CONFLICT_COPY.setup;

/** The address a project is cloned from. */
function cloneUrl(instance: Instance | undefined, projectPath: string) {
  if (!instance) return '';
  if (instance.kind === 'github') return `https://github.com/${projectPath}.git`;
  if (instance.kind === 'azure') {
    // An Azure repository is written project/repository.
    const [project = '', ...rest] = projectPath.split('/');
    return `${instance.baseUrl}/${encodeURIComponent(project)}/_git/${encodeURIComponent(rest.join('/') || project)}`;
  }
  return `${instance.baseUrl}/${projectPath}.git`;
}

/** The page on the host where its own conflict editor lives. */
export function hostConflictUrl(instance: Instance | undefined, webUrl: string) {
  const kind = hostOf(instance).kind;
  return kind === 'azure' ? webUrl : `${webUrl}/conflicts`;
}

function WebFallback({ instance, webUrl }: { instance: Instance | undefined; webUrl: string }) {
  const host = hostOf(instance);
  return (
    <div className='flex flex-col gap-1.5'>
      <Button
        variant='secondary'
        size='sm'
        onClick={() => void openUrl(hostConflictUrl(instance, webUrl))}
      >
        {copy.resolveWeb(host.label)}
      </Button>
      <span className='text-xs text-foreground-subtle'>{copy.resolveWebHint}</span>
    </div>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className='flex min-h-0 flex-1 items-center justify-center overflow-y-auto p-6'>
      <div className='flex w-full max-w-[520px] flex-col gap-4'>{children}</div>
    </div>
  );
}

type NoCloneProps = {
  instance: Instance | undefined;
  projectPath: string;
  webUrl: string;
  locating: boolean;
  onLocate: () => void;
  onCloned: () => void;
};

/** There is no clone yet. Offer to clone or find one, and the host's own editor meanwhile. */
export function NoClone({
  instance,
  projectPath,
  webUrl,
  locating,
  onLocate,
  onCloned
}: NoCloneProps) {
  const [cloning, setCloning] = useState(false);
  return (
    <Frame>
      <div className='flex flex-col gap-1.5'>
        <h2 className='text-[15px] font-semibold'>{copy.noClone}</h2>
        <p className='text-[13.5px] leading-5 text-foreground-muted'>{copy.noCloneBody}</p>
      </div>
      <div className='flex flex-wrap gap-2'>
        <Button onClick={() => setCloning(true)}>{copy.clone}</Button>
        <Button variant='secondary' disabled={locating} onClick={onLocate}>
          {copy.locate}
        </Button>
      </div>
      <WebFallback instance={instance} webUrl={webUrl} />
      <CloneDialog
        open={cloning}
        onOpenChange={(value) => {
          setCloning(value);
          if (!value) onCloned();
        }}
        initialUrl={cloneUrl(instance, projectPath)}
      />
    </Frame>
  );
}

export function Preparing() {
  return (
    <Frame>
      <div className='flex items-center gap-3'>
        <span className='block size-4 animate-spin rounded-full border-2 border-info border-t-transparent motion-reduce:animate-none' />
        <span className='text-[14px] font-medium'>{copy.preparing}</span>
      </div>
      <p className='text-[13px] text-foreground-muted'>{copy.preparingHint}</p>
    </Frame>
  );
}

type FailedProps = {
  error: unknown;
  instance: Instance | undefined;
  webUrl: string;
  onRetry: () => void;
};

/** Preparing failed. Say why in the words of the cause, and keep the host's editor within reach. */
export function PrepareFailed({ error, instance, webUrl, onRetry }: FailedProps) {
  const code = (error as AppError | null)?.code;
  const cause = code === 'unauthorized' ? copy.auth : code === 'network' ? copy.network : null;
  return (
    <Frame>
      <div className='flex items-start gap-3'>
        <FaExclamationTriangle size={14} className='mt-1 shrink-0 text-negative' />
        <div className='flex min-w-0 flex-col gap-1.5'>
          <h2 className='text-[15px] font-semibold'>{copy.failedTitle}</h2>
          {cause && <p className='text-[13.5px] leading-5 text-foreground-muted'>{cause}</p>}
          <pre className='max-h-40 overflow-auto rounded-[8px] bg-well px-3 py-2 font-mono text-xs whitespace-pre-wrap text-foreground-muted ring-1 ring-line-subtle'>
            {describeError(error)}
          </pre>
        </div>
      </div>
      <div className='flex flex-wrap gap-2'>
        <Button onClick={onRetry}>{copy.retry}</Button>
      </div>
      <WebFallback instance={instance} webUrl={webUrl} />
    </Frame>
  );
}

/** The push went through. */
export function Pushed({ onBack }: { onBack: () => void }) {
  return (
    <Frame>
      <div className='flex items-center gap-3'>
        <span className='grid size-6 place-items-center rounded-full bg-positive/20 text-positive'>
          <FaCheck size={11} />
        </span>
        <h2 className='text-[15px] font-semibold'>{CONFLICT_COPY.finish.pushed}</h2>
      </div>
      <p className='text-[13.5px] leading-5 text-foreground-muted'>
        {CONFLICT_COPY.finish.pushedBody}
      </p>
      <div>
        <Button variant='secondary' onClick={onBack}>
          {CONFLICT_COPY.finish.done}
        </Button>
      </div>
    </Frame>
  );
}
