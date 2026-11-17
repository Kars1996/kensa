import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { useShell } from '@/lib/shell-context';

import { COPY } from '@/constants';

/** Tells the user why an action failed. Any part of the app can open it with `showError`. */
export function ErrorDialog() {
  const { errorDialog, clearError } = useShell();
  return (
    <Dialog open={errorDialog !== null} onOpenChange={(open) => !open && clearError()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{errorDialog?.title}</DialogTitle>
          <DialogDescription className='break-words whitespace-pre-wrap'>
            {errorDialog?.message}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant='secondary' onClick={clearError}>
            {COPY.errors.dismiss}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
