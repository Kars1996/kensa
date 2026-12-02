import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';

/** A question with a cancel and a confirm button. The confirm button is red when it destroys something. */
export function ConfirmDialog({
  open,
  title,
  body,
  extra,
  confirm,
  cancel,
  destructive,
  onConfirm,
  onClose
}: {
  open: boolean;
  title: string;
  body: string;
  /** More text under the body, such as a warning about what else changes. */
  extra?: ReactNode;
  confirm: string;
  cancel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{body}</DialogDescription>
        </DialogHeader>
        {extra}
        <DialogFooter>
          <Button variant='ghost' onClick={onClose}>
            {cancel}
          </Button>
          <Button variant={destructive ? 'destructive' : 'default'} onClick={onConfirm} autoFocus>
            {confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
