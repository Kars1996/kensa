import { FaCheck } from 'react-icons/fa';

import { cn } from '@/lib/utils';

type Props = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  className?: string;
  tip?: string;
};

/** The design's checkbox with its label. The real input stays for the keyboard and screen readers. */
export function Checkbox({ checked, onChange, label, className, tip }: Props) {
  return (
    <label
      data-tip={tip}
      className={cn(
        'inline-flex cursor-pointer items-center gap-2 text-[13px] text-foreground-muted transition-colors hover:text-foreground',
        checked && 'text-foreground',
        className
      )}
    >
      <input
        type='checkbox'
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className='peer sr-only'
      />
      <span
        className={cn(
          'grid size-4 place-items-center rounded-[5px] text-[#141413] transition-colors',
          'shadow-[inset_0_0_0_1px_rgba(255,255,255,.16)] peer-focus-visible:ring-2 peer-focus-visible:ring-ring',
          checked && 'bg-foreground shadow-none'
        )}
      >
        {checked && <FaCheck size={9} />}
      </span>
      {label}
    </label>
  );
}
