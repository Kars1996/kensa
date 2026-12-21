import { Fragment } from 'react';

import { useHotkeys } from 'react-hotkeys-hook';

import {
  EntryRow,
  SHOWN,
  type Entry,
  type EntryGroup
} from '@/components/global/command-menu-rows';
import { CommandSettings } from '@/components/global/command-menu-settings';
import { PersonalCommands } from '@/components/personal/command-items';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandList
} from '@/components/ui/command';
import {
  RANKED_GROUPS,
  isHidden,
  orderGroups,
  priorityScore,
  toggleMark,
  type ItemMark
} from '@/lib/command-priority';
import { parsePrefix } from '@/lib/command-rank';
import { hostWords } from '@/lib/host-words';
import { useSharedWords } from '@/lib/hosts';

import { COMMAND_COPY, COPY } from '@/constants';

import { OpenPullDialog } from './open-pull-dialog';
import { Key, ShortcutSheet } from './shortcut-sheet';
import { useCommandEntries } from './use-command-entries';
import { useCommandMenuState } from './use-command-menu-state';

const MARK_KEYS = [
  ['pin', 'commandPin'],
  ['boost', 'commandBoost'],
  ['lower', 'commandLower'],
  ['hide', 'commandHide']
] as const;

/** The ⌘K menu: jump to a screen, a request, an issue or a repo, find a person, or run an action. */
export function CommandMenu() {
  const shared = useSharedWords();
  const {
    commandMenuOpen,
    setCommandMenuOpen,
    toggleSidebar,
    toggleDevToolbar,
    addLocalRepo,
    navigate,
    keys,
    label,
    sheetOpen,
    setSheetOpen,
    openPullOpen,
    setOpenPullOpen,
    query,
    setQuery,
    selected,
    setSelected,
    now,
    listRef,
    choiceFor,
    setChoiceFor,
    setOverride,
    scope,
    scopeOrigin,
    scoped,
    changeQuery,
    stepBackOrClose,
    status,
    announce,
    instances,
    repos,
    inboxLoading,
    inbox,
    refMark,
    issueHosts,
    cachedIssues,
    focus,
    setFocus,
    focusable,
    learning,
    priority,
    setPriority,
    params,
    onMergeRequest,
    lastCommit,
    onIssue,
    issueDetail,
    current,
    workOnRequest,
    cherryPick,
    closeMenu,
    run
  } = useCommandMenuState();

  const { copy, prefix, rest, mode, entries, peopleList } = useCommandEntries({
    commandMenuOpen,
    toggleSidebar,
    toggleDevToolbar,
    addLocalRepo,
    navigate,
    label,
    setSheetOpen,
    setOpenPullOpen,
    query,
    choiceFor,
    scoped,
    changeQuery,
    instances,
    repos,
    inbox,
    refMark,
    issueHosts,
    cachedIssues,
    focus,
    setFocus,
    focusable,
    learning,
    params,
    onMergeRequest,
    lastCommit,
    onIssue,
    issueDetail,
    current,
    workOnRequest,
    cherryPick
  });
  const byId = new Map(entries.map((entry) => [entry.id, entry]));

  /**
   * The entries of a group, best first: pinned, then raised and most used. Hidden ones are left
   * out unless the person typed their name or used a prefix.
   */
  const ordered = (group: EntryGroup) =>
    entries
      .filter((entry) => entry.group === group && !isHidden(entry, priority, rest, prefix ?? ''))
      .map((entry, index) => ({
        entry,
        index,
        score: priorityScore('', entry, priority, learning.learned, prefix ?? '', now)
      }))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .map((item) => item.entry);

  // Pin, raise, lower or hide the selected item. The same key again clears the mark.
  const markSelected = (mark: ItemMark) => {
    const entry = byId.get(selected.replace(/^recent:/, ''));
    if (!entry || scoped || choiceFor) return;
    const next = toggleMark(priority, entry.id, entry.title, mark);
    setPriority(next);
    announce(COMMAND_COPY.marked(next.items[entry.id]?.mark ?? null, entry.title));
  };
  const markOptions = { preventDefault: true, enableOnFormTags: true, enabled: commandMenuOpen };
  useHotkeys(keys('commandPin'), () => markSelected('pin'), markOptions);
  useHotkeys(keys('commandBoost'), () => markSelected('boost'), markOptions);
  useHotkeys(keys('commandLower'), () => markSelected('lower'), markOptions);
  useHotkeys(keys('commandHide'), () => markSelected('hide'), markOptions);

  const pick = (entry: Entry) => {
    learning.record(entry.id, prefix ?? '');
    if (entry.keepOpen) entry.onSelect();
    else run(entry.onSelect)();
  };
  const shown = SHOWN[mode];
  const recentEntries =
    mode === 'all' && !scoped && !choiceFor && query === ''
      ? learning.recents
          .map((id) => byId.get(id))
          .filter((entry): entry is Entry => entry !== undefined)
          .slice(0, 5)
      : [];
  const headings: Record<(typeof RANKED_GROUPS)[number], string> = {
    this:
      onIssue && issueDetail
        ? issueDetail.issue.key
        : current
          ? COPY.commandMenu.onThis(refMark(current.row.instanceId, current.row.iid))
          : '',
    goTo: COPY.commandMenu.goTo,
    requests: hostWords(COPY.commandMenu.mergeRequests, shared),
    issues: COPY.issues.command.group,
    repos: COPY.commandMenu.repositories,
    focus: COPY.focus.all,
    actions: COPY.commandMenu.actions
  };
  const group = (id: EntryGroup, heading: string) => {
    const list = ordered(id);
    if (!shown.includes(id) || list.length === 0) return null;
    return (
      <CommandGroup key={id} heading={heading}>
        {list.map((entry) => (
          <EntryRow
            key={entry.id}
            entry={entry}
            query={rest}
            onPick={pick}
            mark={priority.items[entry.id]?.mark}
          />
        ))}
      </CommandGroup>
    );
  };

  // The score cmdk sorts by: match, learned use and the priorities. Zero hides the item.
  const filter = (value: string, search: string, words?: string[]) => {
    const parsed = scoped || choiceFor ? { prefix: null, rest: search } : parsePrefix(search);
    const id = value.replace(/^recent:/, '');
    if (byId.get(id)?.group === 'personRequests') return 1;
    return priorityScore(
      parsed.rest,
      {
        id,
        group: byId.get(id)?.group ?? 'actions',
        title: words?.[0] ?? value,
        words: words?.slice(1)
      },
      priority,
      learning.learned,
      parsed.prefix ?? '',
      now
    );
  };
  const preview = byId.get(selected.replace(/^recent:/, ''))?.preview;

  // Tab moves to the first item of the next group, Shift Tab to the previous one.
  const cycleGroup = (delta: 1 | -1) => {
    const groups = [
      ...(listRef.current?.querySelectorAll<HTMLElement>('[cmdk-group]') ?? [])
    ].filter((element) => element.querySelector('[cmdk-item]'));
    if (groups.length === 0) return;
    const at = groups.findIndex((element) =>
      element.querySelector('[cmdk-item][data-selected="true"]')
    );
    const next = groups[(at + delta + groups.length) % groups.length];
    const value = next.querySelector('[cmdk-item]')?.getAttribute('data-value');
    if (value) setSelected(value);
  };

  return (
    <>
      <CommandDialog
        open={commandMenuOpen}
        onOpenChange={(open, details) => {
          // Escape steps back a level before it closes the menu.
          if (!open && details.reason === 'escape-key' && stepBackOrClose()) {
            details.cancel();
            return;
          }
          if (open) setCommandMenuOpen(true);
          else closeMenu();
        }}
        title={COPY.titleBar.search}
        description={COPY.commandMenu.placeholder}
        commandProps={{ filter, value: selected, onValueChange: setSelected }}
      >
        <CommandInput
          value={query}
          onValueChange={changeQuery}
          placeholder={
            choiceFor
              ? COPY.commandMenu.settings.choose(choiceFor.title)
              : scoped
                ? COPY.commandMenu.settings.scopePlaceholder
                : COPY.commandMenu.placeholder
          }
          onKeyDown={(event) => {
            if (event.key === 'Tab' && !choiceFor) {
              event.preventDefault();
              cycleGroup(event.shiftKey ? -1 : 1);
              return;
            }
            // Backspace on an empty box steps back out of a list of options, or out of the scope.
            if (event.key !== 'Backspace' || query !== '') return;
            if (choiceFor) setChoiceFor(null);
            else if (scoped) setOverride('all');
          }}
        />
        {scoped && (
          <div className='flex items-center gap-2 border-b border-line-subtle px-4 py-1.5 text-xs text-foreground-subtle'>
            <span className='rounded bg-surface-3 px-1.5 py-0.5 text-[11px] text-foreground-muted'>
              {COPY.commandMenu.settings.scopeLabel}
            </span>
            {choiceFor && (
              <>
                <span aria-hidden>›</span>
                <span className='text-foreground-muted'>{choiceFor.title}</span>
              </>
            )}
          </div>
        )}
        {prefix && !scoped && (
          <div className='flex items-center gap-2 border-b border-line-subtle px-4 py-1.5 text-xs text-foreground-subtle'>
            <span className='rounded bg-surface-3 px-1.5 py-0.5 font-mono text-[11px] text-foreground-muted'>
              {prefix}
            </span>
            <span>{copy.prefixes.find((item) => item.key === prefix)?.label}</span>
          </div>
        )}
        <CommandList ref={listRef}>
          {!scoped && (
            <CommandEmpty>
              <p className='text-foreground-muted'>
                {prefix === '@' && peopleList.length === 0 && !inboxLoading
                  ? copy.noPeople
                  : copy.noResults(rest.trim() || query)}
              </p>
              <p className='mt-1 text-xs text-foreground-subtle'>{copy.noResultsTip}</p>
            </CommandEmpty>
          )}
          <CommandSettings
            query={query}
            scope={scope}
            choiceFor={choiceFor}
            onChoiceFor={(entry) => {
              setChoiceFor(entry);
              setQuery('');
            }}
            onClose={closeMenu}
            announce={announce}
          />
          {!choiceFor && !scoped && (
            <>
              {recentEntries.length > 0 && (
                <CommandGroup heading={copy.recents}>
                  {recentEntries.map((entry) => (
                    <EntryRow
                      key={entry.id}
                      value={`recent:${entry.id}`}
                      entry={entry}
                      query=''
                      onPick={pick}
                      mark={priority.items[entry.id]?.mark}
                    />
                  ))}
                </CommandGroup>
              )}
              {group('personRequests', copy.requestsOf(rest.split(' ')[0] ?? ''))}
              {group('people', copy.people)}
              {orderGroups(RANKED_GROUPS, priority).map((id) => (
                <Fragment key={id}>
                  {id === 'requests' &&
                    shown.includes('requests') &&
                    inboxLoading &&
                    inbox.length === 0 && (
                      <CommandGroup heading={hostWords(COPY.commandMenu.mergeRequests, shared)}>
                        <div className='px-2 py-3 text-xs text-foreground-subtle' role='status'>
                          {copy.loading}
                        </div>
                      </CommandGroup>
                    )}
                  {group(id, headings[id])}
                  {id === 'goTo' && (mode === 'all' || mode === '>') && (
                    <PersonalCommands query={rest} run={run} />
                  )}
                </Fragment>
              ))}
              {group('help', copy.help)}
            </>
          )}
        </CommandList>
        {preview && (
          <div className='truncate border-t border-line-subtle px-4 py-1.5 text-xs text-foreground-muted'>
            {preview}
          </div>
        )}
        <div className='flex flex-col gap-1.5 border-t border-line px-4 py-2 text-xs text-foreground-subtle'>
          <div className='flex flex-wrap items-center gap-x-4 gap-y-1'>
            <span className='whitespace-nowrap'>
              <Key>↑</Key>
              <Key>↓</Key> {COPY.commandMenu.move}
            </span>
            <span className='whitespace-nowrap'>
              <Key>↵</Key> {COPY.commandMenu.run}
            </span>
            <span className='whitespace-nowrap'>
              <Key>Tab</Key> {copy.groups}
            </span>
            <span className='whitespace-nowrap'>
              <Key>Esc</Key>{' '}
              {choiceFor || (scoped && scopeOrigin === 'typed')
                ? COPY.commandMenu.settings.stepBack
                : COPY.commandMenu.close}
            </span>
            {!scoped && !choiceFor && (
              <span className='ml-auto flex flex-wrap items-center gap-x-3 gap-y-1'>
                {MARK_KEYS.map(([mark, id]) => (
                  <span key={mark} className='whitespace-nowrap'>
                    <Key>{label(id)}</Key>
                    {COMMAND_COPY.keys[mark]}
                  </span>
                ))}
              </span>
            )}
          </div>
          <span className='leading-snug' role='status' aria-live='polite'>
            {status ||
              (scoped
                ? COPY.commandMenu.settings.scopeFooter
                : query === ''
                  ? COPY.commandMenu.settings.scopeTip
                  : COPY.commandMenu.shortcutsHint)}
          </span>
        </div>
      </CommandDialog>
      <ShortcutSheet open={sheetOpen} onOpenChange={setSheetOpen} />
      <OpenPullDialog open={openPullOpen} onOpenChange={setOpenPullOpen} />
    </>
  );
}
