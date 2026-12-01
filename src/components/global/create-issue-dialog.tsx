import { useRef, useState, type ReactNode } from 'react';

import { useNavigate } from '@tanstack/react-router';

import { MarkdownEditor } from '@/components/global/markdown-editor';
import { Toggle } from '@/components/global/toggle';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SelectField } from '@/components/ui/select';
import {
  closeCreateIssue,
  useCreateIssueState,
  type CreateIssueRequest
} from '@/hooks/use-create-issue';
import { hostTitle } from '@/lib/hosts';
import { firstStateOf, statesOfKind } from '@/lib/issues-model';
import {
  useIssueActions,
  useIssueInstances,
  useIssueOptions,
  useIssueUpload
} from '@/lib/issues-queries';
import { keysLabel } from '@/lib/shortcuts';
import { PersonAvatar } from '@/routes/issues/-components/issue-chips';
import { PriorityIcon } from '@/routes/issues/-components/issue-icons';
import {
  ChoiceList,
  labelChoices,
  personChoices,
  priorityChoices
} from '@/routes/issues/-components/issue-picker';

import { COPY } from '@/constants';

const CHIP =
  'inline-flex h-8 items-center gap-2 rounded-[10px] bg-white/4 px-2.5 text-[13px] text-foreground-muted ring-1 ring-white/8 transition-colors outline-none hover:text-foreground data-popup-open:text-foreground';

function ChipPicker({
  label,
  trigger,
  children
}: {
  label: string;
  trigger: ReactNode;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger aria-label={label} className={CHIP}>
        {trigger}
      </PopoverTrigger>
      <PopoverContent align='start' className='w-64 gap-0 p-0'>
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  );
}

/** The form for a new issue. It opens from the `c` key, ⌘K and the plus on a group. */
export function CreateIssueDialog() {
  const { open, request } = useCreateIssueState();
  const { instances } = useIssueInstances();
  if (instances.length === 0) return null;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeCreateIssue()}>
      <DialogContent className='sm:max-w-xl'>
        <DialogHeader>
          <DialogTitle>{COPY.issues.create.title}</DialogTitle>
        </DialogHeader>
        {open && <CreateForm request={request} />}
      </DialogContent>
    </Dialog>
  );
}

function CreateForm({ request }: { request: CreateIssueRequest }) {
  const copy = COPY.issues.create;
  const navigate = useNavigate();
  const { instances } = useIssueInstances();
  const { create } = useIssueActions();
  const [instanceId, setInstanceId] = useState(request.instanceId ?? instances[0].id);
  const [project, setProject] = useState(request.project ?? '');
  const [kind, setKind] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assigneeId, setAssigneeId] = useState<string | null>(null);
  const [priority, setPriority] = useState(0);
  const [labels, setLabels] = useState<string[]>([]);
  const [more, setMore] = useState(false);
  const [version, setVersion] = useState(0);
  const [made, setMade] = useState<{ key: string; instanceId: number; id: number } | null>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  // The issue does not exist yet, so a file only gets an address and is not attached.
  const upload = useIssueUpload(instanceId, null);

  const { data: all } = useIssueOptions(instanceId, null);
  const { data: options } = useIssueOptions(instanceId, project || null, project !== '');
  const projects = all?.projects ?? [];
  const chosenProject = project || projects[0] || '';
  const chosenKind = kind || options?.kinds[0] || all?.kinds[0] || '';
  const people = options?.people ?? all?.people ?? [];
  const person = people.find((item) => item.id === assigneeId) ?? null;

  // A change of account starts the project and the people over, as they belong to the account.
  const changeAccount = (id: number) => {
    setInstanceId(id);
    setProject('');
    setKind('');
    setAssigneeId(null);
    setLabels([]);
  };

  const ready = title.trim() !== '' && chosenProject !== '' && !create.isPending;
  const submit = () => {
    if (!ready) return;
    // The plus of a group asks for that group's first state among the states of this kind. The host
    // takes it with the create, so no second call is needed.
    const kindStates = statesOfKind(options ?? all, chosenKind);
    const start =
      kindStates.find((state) => state.name === request.state) ??
      (request.category ? firstStateOf(kindStates, request.category) : null);
    create.mutate(
      {
        instanceId,
        issue: {
          project: chosenProject,
          kind: chosenKind,
          title: title.trim(),
          description,
          assigneeId,
          priority: priority || null,
          labels,
          state: start?.name ?? null,
          iteration: null,
          parentId: null
        }
      },
      {
        onSuccess: (issue) => {
          if (more) {
            setMade({ key: issue.key, instanceId: issue.instanceId, id: issue.id });
            setTitle('');
            setDescription('');
            setVersion((value) => value + 1);
            titleRef.current?.focus();
            return;
          }
          closeCreateIssue();
          void navigate({
            to: '/issues/$instance/$id',
            params: { instance: String(issue.instanceId), id: String(issue.id) }
          });
        }
      }
    );
  };
  const onKey = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className='flex flex-col gap-3' onKeyDown={onKey}>
      <div className='flex flex-wrap gap-2'>
        {instances.length > 1 && (
          <SelectField
            aria-label={copy.account}
            value={String(instanceId)}
            onValueChange={(value) => changeAccount(Number(value))}
            options={instances.map((instance) => ({
              value: String(instance.id),
              label: hostTitle(instance)
            }))}
          />
        )}
        <SelectField
          aria-label={copy.project}
          value={chosenProject}
          onValueChange={setProject}
          options={projects.map((name) => ({ value: name, label: name }))}
        />
        <SelectField
          aria-label={copy.kind}
          value={chosenKind}
          onValueChange={setKind}
          options={(options?.kinds ?? all?.kinds ?? []).map((name) => ({
            value: name,
            label: name
          }))}
        />
      </div>
      <Input
        ref={titleRef}
        autoFocus
        aria-label={copy.titleField}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        placeholder={copy.titlePlaceholder}
        className='h-10 text-[15px] font-medium'
      />
      <MarkdownEditor
        key={version}
        value={description}
        onChange={setDescription}
        instanceId={instanceId}
        projectId={0}
        projectPath={chosenProject}
        upload={upload}
        placeholder={copy.descriptionPlaceholder}
        onModEnter={submit}
        className='max-h-56 min-h-28 overflow-y-auto'
      />
      <div className='flex flex-wrap gap-2'>
        <ChipPicker
          label={copy.assignee}
          trigger={
            <>
              <PersonAvatar person={person} instanceId={instanceId} size={16} />
              {person?.name ?? COPY.issues.pickers.unassigned}
            </>
          }
        >
          {(close) => (
            <ChoiceList
              label={copy.assignee}
              choices={personChoices(people, instanceId, assigneeId ?? '')}
              onSelect={(value) => {
                setAssigneeId(value || null);
                close();
              }}
            />
          )}
        </ChipPicker>
        <ChipPicker
          label={copy.priority}
          trigger={
            <>
              <PriorityIcon priority={priority} />
              {COPY.issues.priorities[priority]}
            </>
          }
        >
          {(close) => (
            <ChoiceList
              label={copy.priority}
              choices={priorityChoices(priority)}
              onSelect={(value) => {
                setPriority(Number(value));
                close();
              }}
            />
          )}
        </ChipPicker>
        <ChipPicker
          label={copy.labels}
          trigger={labels.length > 0 ? labels.join(', ') : copy.labels}
        >
          {() => (
            <ChoiceList
              label={copy.labels}
              choices={labelChoices(options?.labels ?? all?.labels ?? [], (name) =>
                labels.includes(name)
              )}
              onSelect={(name) =>
                setLabels((current) =>
                  current.includes(name)
                    ? current.filter((item) => item !== name)
                    : [...current, name]
                )
              }
            />
          )}
        </ChipPicker>
      </div>
      <div className='flex items-center gap-3 pt-1'>
        <label className='inline-flex cursor-pointer items-center gap-2 text-[13px] text-foreground-muted'>
          <Toggle checked={more} onChange={setMore} label={copy.createMore} />
          {copy.createMore}
        </label>
        {made && more && (
          <span className='text-xs text-foreground-subtle' role='status'>
            {copy.created(made.key)}
          </span>
        )}
        <span className='flex-1' />
        <Button variant='ghost' onClick={closeCreateIssue}>
          {copy.cancel}
        </Button>
        <Button disabled={!ready} onClick={submit}>
          {create.isPending ? copy.creating : copy.submit}
          <kbd className='ml-1 rounded bg-black/15 px-1 font-sans text-[11px]'>
            {keysLabel('mod+enter')}
          </kbd>
        </Button>
      </div>
    </div>
  );
}
