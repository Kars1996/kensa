import { useState } from 'react';

import {
  FaChevronRight,
  FaEllipsisH,
  FaExpandAlt,
  FaCompressAlt,
  FaPaperclip,
  FaTimes
} from 'react-icons/fa';

import { Kbd } from '@/components/global/kbd';
import { PillPicker, type PillPickerProps } from '@/components/global/pill-picker';
import { Toggle } from '@/components/global/toggle';
import { Button } from '@/components/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { closeCreateIssue, useCreateIssueState } from '@/hooks/use-create-issue';
import { canUpload, hostTitle } from '@/lib/hosts';
import { useIssueInstances } from '@/lib/issues-queries/core';
import { keysLabel } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';
import { ParentPicker } from '@/routes/issues/$instance/-components/issue-estimate-parent';
import { PersonAvatar } from '@/routes/issues/-components/issue-chips';
import { KindIcon, PriorityIcon, StatusIcon } from '@/routes/issues/-components/issue-icons';
import {
  ChoiceList,
  labelChoices,
  PersonList,
  priorityChoices
} from '@/routes/issues/-components/issue-picker';

import { COPY } from '@/constants';

import { MarkdownEditor } from './markdown-editor';
import { useCreateIssueForm, type FormProps } from './use-create-issue-form';

const copy = COPY.issues.create;

const PILL =
  'inline-flex h-7 max-w-52 items-center gap-1.5 rounded-full bg-white/[0.04] px-2.5 text-[13px] text-foreground-muted ring-1 ring-white/8 transition-colors outline-none hover:bg-white/[0.07] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 data-popup-open:bg-white/[0.08] data-popup-open:text-foreground motion-reduce:transition-none';
/** A pill that holds a choice reads brighter than one that is still empty, as in Linear. */
const CHOSEN = 'bg-white/[0.07] font-medium text-foreground';

function IssuePill({ chosen, ...props }: Omit<PillPickerProps, 'className'> & { chosen: boolean }) {
  return <PillPicker {...props} className={cn(PILL, chosen && CHOSEN)} />;
}

/** Each type with a line that says what it is for, so nobody has to guess what "Task" means here. */
function KindList({
  kinds,
  current,
  onSelect
}: {
  kinds: string[];
  current: string;
  onSelect: (kind: string) => void;
}) {
  const copy = COPY.issues.create;
  return (
    <Command>
      <CommandInput placeholder={COPY.issues.pickers.filter(copy.kind)} />
      <p className='px-3 pt-1.5 pb-1 text-xs text-foreground-subtle'>{copy.typeHelp}</p>
      <CommandList>
        <CommandEmpty>{COPY.issues.pickers.none}</CommandEmpty>
        <CommandGroup>
          {kinds.map((kind) => (
            <CommandItem
              key={kind}
              value={kind}
              onSelect={() => onSelect(kind)}
              data-checked={kind === current}
              className='items-start gap-2.5 py-1.5'
            >
              <KindIcon kind={kind} size={13} className='mt-0.5' />
              <span className='flex min-w-0 flex-1 flex-col'>
                <span className='truncate'>{kind}</span>
                {copy.kindHints[kind.toLowerCase()] && (
                  <span className='truncate text-xs text-foreground-subtle'>
                    {copy.kindHints[kind.toLowerCase()]}
                  </span>
                )}
              </span>
            </CommandItem>
          ))}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

/** The form for a new issue. It opens from the `c` key, ⌘K and the plus on a group. */
export function CreateIssueDialog() {
  const { open, request } = useCreateIssueState();
  const { instances } = useIssueInstances();
  const [expanded, setExpanded] = useState(false);
  if (instances.length === 0) return null;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeCreateIssue()}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          'gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[680px]',
          expanded && 'sm:max-w-[860px]'
        )}
      >
        {open && (
          <CreateForm
            request={request}
            expanded={expanded}
            onToggleExpanded={() => setExpanded((value) => !value)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CreateForm(props: FormProps) {
  const { expanded, onToggleExpanded } = props;
  const {
    instances,
    create,
    instanceId,
    setDismissed,
    setPickedState,
    title,
    setTitle,
    description,
    setDescription,
    assigneeId,
    setAssignee,
    priority,
    setPriority,
    labels,
    setLabels,
    iteration,
    setIteration,
    parent,
    setParent,
    more,
    setMore,
    version,
    uploading,
    setUploading,
    openFiles,
    made,
    titleRef,
    host,
    upload,
    projects,
    chosenProject,
    known,
    kinds,
    kind,
    people,
    person,
    suggestion,
    showSuggestion,
    kindStates,
    shownState,
    changeAccount,
    changeProject,
    changeKind,
    ready,
    submit,
    onKey,
    onAttachReady
  } = useCreateIssueForm(props);

  return (
    <div className='flex flex-col' onKeyDown={onKey}>
      <header className='flex items-center gap-1.5 px-4 pt-3.5'>
        {instances.length > 1 && (
          <>
            <IssuePill
              label={copy.account}
              chosen
              trigger={
                <>
                  <span className={cn('size-1.5 rounded-full', host.dot)} />
                  <span className='truncate'>{host.short}</span>
                </>
              }
            >
              {(close) => (
                <ChoiceList
                  label={copy.account}
                  choices={instances.map((instance) => ({
                    value: String(instance.id),
                    label: hostTitle(instance),
                    checked: instance.id === instanceId
                  }))}
                  onSelect={(value) => {
                    changeAccount(Number(value));
                    close();
                  }}
                />
              )}
            </IssuePill>
            <FaChevronRight size={9} aria-hidden className='text-foreground-subtle' />
          </>
        )}
        <IssuePill
          label={copy.project}
          chosen
          trigger={<span className='truncate'>{chosenProject || copy.noProject}</span>}
        >
          {(close) => (
            <ChoiceList
              label={copy.project}
              choices={projects.map((name) => ({
                value: name,
                label: name,
                checked: name === chosenProject
              }))}
              onSelect={(name) => {
                changeProject(name);
                close();
              }}
            />
          )}
        </IssuePill>
        <FaChevronRight size={9} aria-hidden className='text-foreground-subtle' />
        <DialogTitle className='text-[13px] font-medium'>{copy.breadcrumb}</DialogTitle>
        <span className='flex-1' />
        <button
          type='button'
          aria-label={expanded ? copy.shrink : copy.expand}
          data-tip={expanded ? copy.shrink : copy.expand}
          onClick={onToggleExpanded}
          className='grid size-7 place-items-center rounded-lg text-foreground-subtle transition-colors outline-none hover:bg-white/8 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60'
        >
          {expanded ? <FaCompressAlt size={11} /> : <FaExpandAlt size={11} />}
        </button>
        <button
          type='button'
          aria-label={copy.close}
          data-tip={copy.close}
          onClick={closeCreateIssue}
          className='grid size-7 place-items-center rounded-lg text-foreground-subtle transition-colors outline-none hover:bg-white/8 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60'
        >
          <FaTimes size={12} />
        </button>
      </header>

      <div className='flex flex-col gap-2 px-5 pt-4'>
        <input
          ref={titleRef}
          aria-label={copy.titleField}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder={copy.titlePlaceholder}
          className='w-full bg-transparent text-[20px] leading-7 font-semibold tracking-[-0.01em] outline-none placeholder:text-foreground-subtle/70'
        />
        <MarkdownEditor
          key={version}
          variant='bare'
          value={description}
          onChange={setDescription}
          instanceId={instanceId}
          projectId={0}
          projectPath={chosenProject}
          upload={upload}
          placeholder={copy.descriptionPlaceholder}
          onModEnter={submit}
          onAttachReady={onAttachReady}
          onUploading={setUploading}
          className={cn(
            'overflow-y-auto text-foreground-muted [&_.ProseMirror]:min-h-20 [&_.ProseMirror]:text-[14px]',
            expanded ? 'max-h-[46vh] min-h-48' : 'max-h-56 min-h-24'
          )}
        />
      </div>

      <div className='flex flex-wrap items-center gap-1.5 px-5 pt-3 pb-4'>
        <IssuePill
          label={copy.status}
          chosen={shownState !== undefined}
          trigger={
            <>
              <StatusIcon category={shownState?.category ?? 'backlog'} />
              <span className='truncate'>{shownState?.name ?? copy.status}</span>
            </>
          }
        >
          {(close) => (
            <ChoiceList
              label={copy.status}
              choices={kindStates.map((state) => ({
                value: state.name,
                label: state.name,
                icon: <StatusIcon category={state.category} />,
                checked: state.name === shownState?.name
              }))}
              onSelect={(name) => {
                setPickedState(name);
                close();
              }}
            />
          )}
        </IssuePill>
        <IssuePill
          label={copy.priority}
          chosen={priority !== 0}
          trigger={
            <>
              <PriorityIcon priority={priority} />
              <span className='truncate'>
                {priority === 0 ? copy.priority : COPY.issues.priorityShort[priority]}
              </span>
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
        </IssuePill>
        <IssuePill
          label={copy.assignee}
          chosen={person !== null}
          trigger={
            <>
              <PersonAvatar person={person} instanceId={instanceId} size={16} />
              <span className='truncate'>{person?.name ?? copy.assignee}</span>
            </>
          }
        >
          {(close) => (
            <PersonList
              label={copy.assignee}
              instanceId={instanceId}
              project={chosenProject}
              roster={people}
              current={assigneeId ?? ''}
              onSelect={(_, picked) => {
                setAssignee(picked);
                close();
              }}
            />
          )}
        </IssuePill>
        <IssuePill
          label={copy.typeTitle}
          chosen
          width='w-72'
          trigger={
            <>
              <KindIcon kind={kind} />
              <span className='truncate'>{kind || copy.kind}</span>
            </>
          }
        >
          {(close) => (
            <KindList
              kinds={kinds}
              current={kind}
              onSelect={(next) => {
                changeKind(next);
                close();
              }}
            />
          )}
        </IssuePill>
        <IssuePill
          label={copy.labels}
          chosen={labels.length > 0}
          trigger={
            <span className='truncate'>{labels.length > 0 ? labels.join(', ') : copy.labels}</span>
          }
        >
          {() => (
            <ChoiceList
              label={copy.labels}
              choices={labelChoices(known?.labels ?? [], (name) => labels.includes(name))}
              onSelect={(name) =>
                setLabels((current) =>
                  current.includes(name)
                    ? current.filter((item) => item !== name)
                    : [...current, name]
                )
              }
            />
          )}
        </IssuePill>
        <IssuePill
          label={copy.iteration}
          chosen={iteration !== null}
          trigger={<span className='truncate'>{iteration ?? copy.iteration}</span>}
        >
          {(close) => (
            <ChoiceList
              label={copy.iteration}
              choices={[
                { value: '', label: copy.noIteration, checked: iteration === null },
                ...(known?.iterations ?? []).map((name) => ({
                  value: name,
                  label: name,
                  checked: name === iteration
                }))
              ]}
              onSelect={(value) => {
                setIteration(value || null);
                close();
              }}
            />
          )}
        </IssuePill>
        {parent && (
          <span className={cn(PILL, CHOSEN, 'pr-1.5')}>
            <span className='font-mono text-xs text-foreground-subtle'>{parent.key}</span>
            <span className='truncate'>{parent.title}</span>
            <button
              type='button'
              aria-label={copy.clearParent}
              onClick={() => setParent(null)}
              className='grid size-4 place-items-center rounded-full hover:bg-white/10'
            >
              <FaTimes size={8} />
            </button>
          </span>
        )}
        <Popover>
          <PopoverTrigger aria-label={copy.more} data-tip={copy.more} className={cn(PILL, 'px-2')}>
            <FaEllipsisH size={11} />
          </PopoverTrigger>
          <PopoverContent align='start' className='w-72 gap-0 p-0'>
            <p className='px-3 pt-2 text-xs font-medium text-foreground-subtle'>{copy.parent}</p>
            <ParentPicker instanceId={instanceId} onChoose={setParent} />
          </PopoverContent>
        </Popover>
      </div>

      <footer className='flex items-center gap-3 px-4 pt-1 pb-4'>
        {canUpload(host) && (
          <button
            type='button'
            aria-label={copy.attach}
            data-tip={copy.attach}
            disabled={openFiles === null}
            onClick={() => openFiles?.()}
            className='grid size-8 place-items-center rounded-full bg-white/[0.05] text-foreground-subtle ring-1 ring-white/8 transition-colors outline-none hover:bg-white/[0.09] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/60 disabled:opacity-50'
          >
            <FaPaperclip size={12} />
          </button>
        )}
        {showSuggestion && suggestion && (
          <span className='inline-flex h-7 items-center gap-1.5 rounded-full px-2 text-xs text-foreground-subtle'>
            <span>{copy.suggested}:</span>
            <KindIcon kind={suggestion} size={11} />
            <span className='font-medium text-foreground-muted'>{suggestion}</span>
            <span aria-hidden>·</span>
            <button
              type='button'
              onClick={() => changeKind(suggestion)}
              className='rounded px-1 font-medium text-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/60'
            >
              {copy.accept}
            </button>
            <button
              type='button'
              aria-label={copy.dismiss}
              onClick={() => setDismissed(suggestion)}
              className='grid size-4 place-items-center rounded-full hover:bg-white/10'
            >
              <FaTimes size={8} />
            </button>
          </span>
        )}
        {uploading > 0 && (
          <span role='status' className='text-xs text-foreground-subtle'>
            {copy.uploading}
          </span>
        )}
        <span className='flex-1' />
        {made && more && (
          <span className='text-xs text-foreground-subtle' role='status'>
            {copy.created(made.key)}
          </span>
        )}
        <label className='inline-flex cursor-pointer items-center gap-2 text-[13px] text-foreground-muted'>
          <Toggle checked={more} onChange={setMore} label={copy.createMore} />
          {copy.createMore}
        </label>
        <Button
          disabled={!ready}
          onClick={submit}
          className='h-8 rounded-full bg-primary px-3.5 text-[13px] font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-45'
        >
          {create.isPending ? copy.creating : copy.submit}
          <Kbd tone='inverse' className='ml-1'>
            {keysLabel('mod+enter')}
          </Kbd>
        </Button>
      </footer>
    </div>
  );
}
