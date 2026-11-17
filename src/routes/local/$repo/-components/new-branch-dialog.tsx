import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';

import { COPY } from '@/constants';

type Props = {
  open: boolean;
  /** The branch the new one starts from. */
  from?: string;
  onOpenChange: (open: boolean) => void;
  onCreate: (name: string) => void;
  pending: boolean;
};

// Git forbids spaces in branch names. Typing a space gives a hyphen.
const toBranchName = (value: string) => value.replace(/\s+/g, '-');

export function NewBranchDialog({ open, from, onOpenChange, onCreate, pending }: Props) {
  const [name, setName] = useState('');
  const copy = COPY.localRepo.newBranch;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) onCreate(name.trim());
          }}
          className='flex flex-col gap-4'
        >
          <DialogHeader>
            <DialogTitle>{copy.title}</DialogTitle>
            <DialogDescription>
              {from ? copy.from(from) : copy.description}
              {from && ` · ${copy.description}`}
            </DialogDescription>
          </DialogHeader>
          <Input
            autoFocus
            value={name}
            onChange={(event) => setName(toBranchName(event.target.value))}
            placeholder={copy.placeholder}
            className='font-mono'
          />
          <DialogFooter>
            <Button type='button' variant='ghost' onClick={() => onOpenChange(false)}>
              {copy.cancel}
            </Button>
            <Button type='submit' disabled={!name.trim() || pending}>
              {copy.create}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
