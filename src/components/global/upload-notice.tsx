import { FaSpinner } from 'react-icons/fa';

import { Button } from '@/components/ui/button';

import { COPY } from '@/constants';

type Props = {
  pending: string[];
  /** Show the GitHub question: store the file in the repository? */
  asking: boolean;
  branch: string;
  onEnable: () => void;
  onDismiss: () => void;
};

/** The line under an editor while files go up, and the GitHub opt-in when a file had nowhere to go. */
export function UploadNotice({ pending, asking, branch, onEnable, onDismiss }: Props) {
  return (
    <>
      {pending.length > 0 && (
        <p className='flex items-center gap-2 px-4 pt-1 pb-1 text-xs text-foreground-subtle'>
          <FaSpinner size={10} className='animate-spin' />
          {COPY.uploads.uploadingNamed(pending)}
        </p>
      )}
      {asking && (
        <div className='mx-3 mb-2 flex flex-col gap-2 rounded-lg bg-white/4 p-3 text-xs text-foreground-muted ring-1 ring-white/8'>
          <p>{COPY.uploads.githubAsk}</p>
          <p className='text-foreground-subtle'>{COPY.uploads.githubBranch(branch)}</p>
          <div className='flex gap-2'>
            <Button size='sm' variant='secondary' className='h-7' onClick={onEnable}>
              {COPY.uploads.githubEnable}
            </Button>
            <Button
              size='sm'
              variant='ghost'
              className='h-7 text-foreground-muted'
              onClick={onDismiss}
            >
              {COPY.uploads.githubDismiss}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
