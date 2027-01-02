import { Button } from '@/components/ui/button';

type Props = {
  label: string;
  hint?: string;
  disabled: boolean;
  /** Why it did not work, or why it cannot start. */
  problem: string | null;
  onStart: () => void;
};

/** The button that asks the user's model for something, before there is an answer to show. */
export function AiStart({ label, hint, disabled, problem, onStart }: Props) {
  return (
    <div className='flex min-w-0 items-center gap-3'>
      <Button variant='secondary' size='sm' data-tip={hint} disabled={disabled} onClick={onStart}>
        {label}
      </Button>
      {problem && <span className='text-xs text-foreground-subtle'>{problem}</span>}
    </div>
  );
}
