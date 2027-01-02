import { useState } from 'react';

import { FaPlus, FaRedo, FaTimes } from 'react-icons/fa';

import { Avatar } from '@/components/global/avatar';
import { Private } from '@/components/global/private';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { HostInfo } from '@/lib/hosts';
import { type MergeRequestDetail, type VoteKind } from '@/lib/ipc';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { useMergeRequestActions } from '../-lib/use-merge-request-actions';
import { useReviewPeople } from '../-lib/use-review-people';
import { PersonSearch } from './person-search';
import { ADD_BUTTON, ICON_BUTTON, type PanelProps, Section, asPickable } from './picker-section';
import { VoteGlyph } from './vote-glyph';

const copy = COPY.mr.people;

type ReviewerPickerProps = {
  detail: MergeRequestDetail;
  host: HostInfo;
  instanceId: number;
  projectId: number;
  iid: number;
  /** Called after someone was picked, so a menu or a popover can close. */
  onDone?: () => void;
};

/** The reviewer picker: search, mark as required where the host allows it, pick to ask or ask again. */
export function ReviewerPicker({
  detail,
  host,
  instanceId,
  projectId,
  iid,
  onDone
}: ReviewerPickerProps) {
  const people = useReviewPeople(instanceId, projectId, iid);
  const { rerequest } = useMergeRequestActions(instanceId, projectId, iid);
  const [required, setRequired] = useState(false);
  const current = reviewerEntries(detail).map((entry) => ({
    username: entry.person.username,
    vote: entry.vote
  }));
  return (
    <PersonSearch
      instanceId={instanceId}
      projectPath={detail.row.projectPath}
      host={host}
      current={current}
      author={detail.row.author.username}
      teams={host.kind === 'github'}
      onPick={(who, already) => {
        if (already === null) {
          people.addReviewer.mutate({ who, required: host.requiredReviewers && required });
        } else if (already === 'asked') {
          people.removeReviewer.mutate(who);
        } else {
          rerequest.mutate(who.username);
        }
        onDone?.();
      }}
      footer={
        host.requiredReviewers ? (
          <label className='flex h-9 cursor-pointer items-center gap-2 px-3 text-[13px] text-foreground-muted edge-t'>
            <input
              type='checkbox'
              checked={required}
              onChange={(event) => setRequired(event.target.checked)}
              className='size-3.5 accent-[var(--primary)]'
            />
            {copy.addAsRequired}
          </label>
        ) : undefined
      }
    />
  );
}

/** What each reviewer decided. Hosts without a vote per person fall back to the reviewer list. */
function reviewerEntries(detail: MergeRequestDetail) {
  if (detail.reviewerVotes.length > 0) return detail.reviewerVotes;
  const approved = new Set(detail.approvals?.approvedBy.map((person) => person.username));
  return detail.reviewers.map((person) => ({
    person,
    vote: (approved.has(person.username) ? 'approved' : 'none') as VoteKind,
    required: false,
    team: false
  }));
}

/** Reviewers with the host's own words, a picker, and a hover button to ask again or remove. */
export function ReviewersSection({ detail, host, instanceId, projectId, iid }: PanelProps) {
  const [open, setOpen] = useState(false);
  const people = useReviewPeople(instanceId, projectId, iid);
  const { rerequest } = useMergeRequestActions(instanceId, projectId, iid);
  const entries = reviewerEntries(detail);
  const isOpen = detail.state === 'opened';
  const status = copy.status[host.kind];
  return (
    <Section
      title={copy.reviewers}
      empty={entries.length === 0 && copy.noReviewers}
      action={
        isOpen ? (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              aria-label={copy.add(copy.reviewers)}
              data-tip={copy.requestReviewHint}
              className={ADD_BUTTON}
            >
              <FaPlus size={10} />
            </PopoverTrigger>
            <PopoverContent align='end' className='w-80 p-0'>
              <ReviewerPicker
                detail={detail}
                host={host}
                instanceId={instanceId}
                projectId={projectId}
                iid={iid}
                onDone={() => setOpen(false)}
              />
            </PopoverContent>
          </Popover>
        ) : undefined
      }
    >
      <ul className='flex flex-col gap-1'>
        {entries.map(({ person, vote, required, team }) => {
          // GitHub can only take back a request that is still open. A review that was given stays.
          const removable = isOpen && !(host.kind === 'github' && vote !== 'none');
          return (
            <li
              key={person.username}
              className='group/person flex min-h-7 items-center gap-2 text-[13px]'
            >
              <Avatar name={person.name} instanceId={instanceId} src={person.avatarUrl} size={22} />
              <span className='min-w-0 truncate'>
                <Private kind='name'>{person.name}</Private>
              </span>
              {host.requiredReviewers && (
                <button
                  type='button'
                  disabled={!isOpen || people.setRequired.isPending}
                  data-tip={required ? copy.makeOptional : copy.makeRequired}
                  aria-label={required ? copy.makeOptional : copy.makeRequired}
                  onClick={() =>
                    people.setRequired.mutate({ who: asPickable(person), required: !required })
                  }
                  className={cn(
                    'rounded px-1.5 py-px text-[10.5px] transition-colors',
                    required
                      ? 'bg-warning/15 text-warning'
                      : 'bg-surface-3 text-foreground-subtle hover:text-foreground'
                  )}
                >
                  {required ? copy.required : copy.optional}
                </button>
              )}
              <span className='flex-1' />
              {isOpen && !team && vote !== 'none' && (
                <button
                  type='button'
                  aria-label={copy.askAgain}
                  data-tip={copy.askAgain}
                  onClick={() => rerequest.mutate(person.username)}
                  className={ICON_BUTTON}
                >
                  <FaRedo size={9} />
                </button>
              )}
              {removable && (
                <button
                  type='button'
                  aria-label={copy.remove(person.name)}
                  data-tip={copy.remove(person.name)}
                  onClick={() => people.removeReviewer.mutate(asPickable(person))}
                  className={ICON_BUTTON}
                >
                  <FaTimes size={9} />
                </button>
              )}
              <span className='flex items-center gap-1 text-xs text-foreground-subtle'>
                <span className='hidden sm:inline'>{status[vote]}</span>
                <VoteGlyph vote={vote} label={status[vote]} />
              </span>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
