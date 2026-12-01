import { WorkItemPicker } from '@/components/global/work-item-picker';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import type { Issue } from '@/lib/bindings.gen';

import { COPY } from '@/constants';

const copy = COPY.localRepo.history.workItems;

/**
 * Pick the work item to link a commit to. For a pushed commit the link is saved on the work item.
 * A commit that is not pushed cannot be linked by Azure yet, so the caller writes `#id` into its
 * message instead, and Azure links it when the commit is pushed.
 */
export function LinkWorkItemDialog({
  open,
  onOpenChange,
  instanceId,
  linked,
  pushed,
  onPick
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  instanceId: number;
  /** Numbers the commit already has, which are left out of the list. */
  linked: number[];
  pushed: boolean;
  onPick: (issue: Issue) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className='gap-3 p-0 sm:max-w-md'>
        <DialogHeader className='px-4 pt-4'>
          <DialogTitle>{copy.linkTitle}</DialogTitle>
          <DialogDescription>{pushed ? copy.pushed : copy.unpushed}</DialogDescription>
        </DialogHeader>
        <WorkItemPicker
          instanceId={instanceId}
          linked={linked}
          onPick={(issue) => {
            onOpenChange(false);
            onPick(issue);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
