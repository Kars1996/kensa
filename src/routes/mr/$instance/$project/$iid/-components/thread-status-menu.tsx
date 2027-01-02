import { FaChevronDown } from 'react-icons/fa';

import { buttonVariants } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import type { ThreadStatus } from '@/lib/ipc';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

const copy = COPY.review;
const STATUSES: ThreadStatus[] = ['active', 'pending', 'fixed', 'wontFix', 'closed', 'byDesign'];

type Props = {
  status: ThreadStatus;
  disabled: boolean;
  onChange: (status: ThreadStatus) => void;
};

/** Where a thread stands on a host with more than resolved or not, as a menu to change it. */
export function ThreadStatusMenu({ status, disabled, onChange }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label={copy.changeStatus}
        className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), 'h-7 gap-1.5')}
      >
        {copy.threadStatus[status]}
        <FaChevronDown size={8} className='text-foreground-subtle' />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end'>
        <DropdownMenuRadioGroup
          value={status}
          onValueChange={(value: ThreadStatus) => onChange(value)}
        >
          {STATUSES.map((item) => (
            <DropdownMenuRadioItem key={item} value={item} closeOnClick>
              {copy.threadStatus[item]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
