import { Component, useState, type ReactNode } from 'react';

import { openUrl } from '@tauri-apps/plugin-opener';
import { FaExclamationTriangle } from 'react-icons/fa';

import { toast } from '@/components/global/toaster';
import { diffDiagnostic, errorText, logDiffProblem } from '@/lib/diff-report';

import { COPY } from '@/constants';

const copy = COPY.diffView;

// Only a title travels in the address. The details are copied, so no code leaves the machine.
const ISSUES_URL = 'https://github.com/Kars1996/kensa/issues/new';

type FailedProps = { name: string; patch?: string; error: unknown };

/** What shows in place of a file that cannot be drawn: the reason, the raw patch and two actions. */
export function DiffFailed({ name, patch, error }: FailedProps) {
  const [raw, setRaw] = useState(false);
  const copyPatch = () => {
    if (!patch) return;
    void navigator.clipboard.writeText(patch).then(() => toast(copy.patchCopied));
  };
  const report = () => {
    const title = `Diff could not be drawn: ${errorText(error)}`;
    void navigator.clipboard
      .writeText(diffDiagnostic(name, error, patch ?? ''))
      .then(() => toast(copy.reportCopied))
      .finally(() => void openUrl(`${ISSUES_URL}?title=${encodeURIComponent(title)}`));
  };
  const button =
    'h-6 rounded-md px-2 text-xs font-medium text-foreground-muted transition-colors hover:bg-white/8 hover:text-foreground disabled:pointer-events-none disabled:opacity-40';
  return (
    <div role='alert' className='flex flex-col gap-2 px-4 py-4'>
      <div className='flex items-start gap-2.5'>
        <FaExclamationTriangle size={12} className='mt-[3px] shrink-0 text-warning' />
        <div className='min-w-0 flex-1'>
          <p className='text-[13px] font-medium'>{copy.failedTitle}</p>
          <p className='text-xs text-foreground-muted'>{copy.failedHint}</p>
          <p className='mt-0.5 truncate font-mono text-[11px] text-foreground-subtle'>
            {errorText(error)}
          </p>
        </div>
        <div className='flex shrink-0 items-center gap-0.5'>
          <button type='button' onClick={() => setRaw((value) => !value)} className={button}>
            {raw ? copy.hidePatch : copy.showPatch}
          </button>
          <button type='button' onClick={copyPatch} disabled={!patch} className={button}>
            {copy.copyPatch}
          </button>
          <button type='button' onClick={report} className={button}>
            {copy.report}
          </button>
        </div>
      </div>
      {raw && (
        <pre className='max-h-80 overflow-auto rounded-lg bg-well p-3 font-mono text-[11.5px] leading-[18px] whitespace-pre text-foreground-muted ring-1 ring-white/7'>
          {patch ?? copy.noPatch}
        </pre>
      )}
    </div>
  );
}

type BoundaryProps = {
  /** The file name, for the log and the report. */
  name: string;
  /** Finds the raw patch of the file for the log, the raw view and the copy button. It runs only after a failure. */
  getPatch?: () => string | undefined;
  /** Draws instead of the fallback for a first failure. Return `null` to use the fallback. */
  retry?: () => ReactNode;
  children: ReactNode;
};

/**
 * Catches a drawing error in one file, so a bad diff does not take the page down. The error goes
 * to the dev log. The user sees the fallback with the raw patch.
 */
export class DiffBoundary extends Component<BoundaryProps, { error: unknown; failed: boolean }> {
  state = { error: null as unknown, failed: false };
  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }
  componentDidCatch(error: unknown) {
    logDiffProblem(this.props.name, error, this.props.getPatch?.());
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const retry = this.props.retry?.();
    if (retry) return retry;
    return (
      <DiffFailed name={this.props.name} patch={this.props.getPatch?.()} error={this.state.error} />
    );
  }
}
