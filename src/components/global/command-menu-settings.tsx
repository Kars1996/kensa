import { useMemo } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FaAdjust, FaArrowLeft, FaChevronRight, FaEyeSlash, FaMagic } from 'react-icons/fa';

import { Highlighted } from '@/components/global/highlighted';
import { CommandGroup, CommandItem, CommandShortcut } from '@/components/ui/command';
import {
  useOpenSetting,
  useOpenSettingsPage,
  useSettingEntries,
  useSettingsPages
} from '@/hooks/use-open-setting';
import type { PaletteScope } from '@/lib/palette-scope';
import { settingsQuery } from '@/lib/queries';
import { recentIds } from '@/lib/settings-recent';
import { SETTINGS_PAGE_BY_ID, type SettingEntry } from '@/lib/settings-registry';
import { searchItems, type Range } from '@/lib/settings-search';
import { canChangeInline, describeValue, readEntry, writeEntry } from '@/lib/settings-values';

import { COPY } from '@/constants';

type Props = {
  query: string;
  scope: PaletteScope;
  /** The choice setting whose options are shown, or null for the normal list. */
  choiceFor: SettingEntry | null;
  onChoiceFor: (entry: SettingEntry | null) => void;
  /** Close the menu, for a setting that is changed on its own page. */
  onClose: () => void;
  /** Say what changed, in the footer, where a screen reader reads it too. */
  announce: (text: string) => void;
};

const MAX_HITS = 8;
const MAX_HITS_SCOPED = 30;
const MAX_RECENT = 5;

/** "Review › Diff and review" for a setting, or just the page when the group has its name. */
function breadcrumbOf(entry: SettingEntry): string {
  const page = SETTINGS_PAGE_BY_ID.get(entry.page);
  if (!page) return '';
  return page.group === page.title ? page.title : `${page.group} › ${page.title}`;
}

type Hit = { entry: SettingEntry; titleRanges: Range[] };

type RowProps = {
  hit: Hit;
  value: string;
  onSelect: () => void;
};

/** One setting: its page, its name, its value as a pill, and what Enter does to it. */
function SettingResult({ hit, value, onSelect }: RowProps) {
  const copy = COPY.commandMenu.settings;
  const { entry, titleRanges } = hit;
  const control = entry.control;
  const page = SETTINGS_PAGE_BY_ID.get(entry.page);
  const Icon = page?.icon;
  const inline = canChangeInline(entry);
  const verb =
    inline && control.kind === 'toggle' ? copy.toggles : inline ? copy.chooses : copy.opens;
  return (
    <CommandItem forceMount value={`setting ${entry.id}`} onSelect={onSelect}>
      {Icon && <Icon />}
      <span className='min-w-0 flex-1 truncate'>
        <Highlighted text={entry.title} ranges={titleRanges} />
      </span>
      <span className='hidden shrink-0 text-xs text-foreground-subtle group-data-[selected=true]/command-item:inline'>
        {verb}
      </span>
      <span className='shrink-0 text-xs text-foreground-subtle group-data-[selected=true]/command-item:hidden'>
        {breadcrumbOf(entry)}
      </span>
      {value && control.kind !== 'action' && (
        <span className='max-w-40 shrink-0 truncate rounded bg-surface-3 px-1.5 py-0.5 text-[11px] text-foreground-muted'>
          {value}
        </span>
      )}
      {inline && control.kind === 'choice' && (
        <FaChevronRight size={10} className='text-foreground-subtle' />
      )}
    </CommandItem>
  );
}

/**
 * Settings inside the command menu. A switch flips on Enter, a choice opens its options, and any
 * other setting opens its page with the row lit. The menu stays open after a change, so the new
 * value shows on the row. In the settings scope it lists the settings changed last, and more hits.
 */
export function CommandSettings({
  query,
  scope,
  choiceFor,
  onChoiceFor,
  onClose,
  announce
}: Props) {
  const copy = COPY.commandMenu.settings;
  const client = useQueryClient();
  const { data: saved } = useQuery(settingsQuery);
  const entries = useSettingEntries();
  const pages = useSettingsPages();
  const openSetting = useOpenSetting();
  const openPage = useOpenSettingsPage();
  const scoped = scope === 'settings';
  const byId = (id: string) => entries.find((entry) => entry.id === id);

  const hits: Hit[] = useMemo(
    () =>
      searchItems(
        entries.map((entry) => ({
          id: entry.id,
          title: entry.title,
          hint: entry.hint,
          keywords: entry.keywords,
          page: SETTINGS_PAGE_BY_ID.get(entry.page)?.title,
          entry
        })),
        query,
        scoped ? MAX_HITS_SCOPED : MAX_HITS
      ).map((hit) => ({ entry: hit.item.entry, titleRanges: hit.titleRanges })),
    [entries, query, scoped]
  );

  const change = (entry: SettingEntry, value: unknown) => {
    writeEntry(client, entry, value);
    announce(copy.changed(entry.title, describeValue(entry, value)));
  };
  const valueOf = (entry: SettingEntry) => describeValue(entry, readEntry(saved, entry));

  if (choiceFor && choiceFor.control.kind === 'choice') {
    const control = choiceFor.control;
    const current = readEntry(saved, choiceFor);
    return (
      <CommandGroup heading={choiceFor.title}>
        <CommandItem value='back' onSelect={() => onChoiceFor(null)}>
          <FaArrowLeft />
          <span>{copy.back}</span>
        </CommandItem>
        {control.options.map((option) => (
          <CommandItem
            key={String(option.value)}
            value={`option ${option.label}`}
            data-checked={option.value === current}
            onSelect={() => {
              change(choiceFor, option.value);
              onChoiceFor(null);
            }}
          >
            <span>{option.label}</span>
          </CommandItem>
        ))}
      </CommandGroup>
    );
  }

  const select = (entry: SettingEntry) => {
    const control = entry.control;
    if (canChangeInline(entry) && control.kind === 'toggle') {
      change(entry, !readEntry(saved, entry));
    } else if (canChangeInline(entry) && control.kind === 'choice') {
      onChoiceFor(entry);
    } else {
      onClose();
      openSetting(entry);
    }
  };

  const searching = query.trim() !== '';
  const recent: Hit[] =
    scoped && !searching
      ? recentIds(saved)
          .map((id) => byId(id))
          .filter((entry): entry is SettingEntry => entry !== undefined)
          .slice(0, MAX_RECENT)
          .map((entry) => ({ entry, titleRanges: [] }))
      : [];

  const results = (list: Hit[], heading: string) => (
    <CommandGroup forceMount heading={heading}>
      {list.map((hit) => (
        <SettingResult
          key={hit.entry.id}
          hit={hit}
          value={valueOf(hit.entry)}
          onSelect={() => select(hit.entry)}
        />
      ))}
    </CommandGroup>
  );

  const pagesGroup = (
    <CommandGroup heading={scoped ? copy.allSettings : copy.pagesGroup}>
      {pages.map((page) => {
        const Icon = page.icon;
        return (
          <CommandItem
            key={page.id}
            value={`${copy.openPage(page.title)} ${page.keywords.join(' ')}`}
            onSelect={() => {
              onClose();
              openPage(page);
            }}
          >
            <Icon />
            <span>{scoped ? page.title : copy.openPage(page.title)}</span>
            {scoped && <span className='ml-auto text-xs text-foreground-subtle'>{page.group}</span>}
          </CommandItem>
        );
      })}
    </CommandGroup>
  );

  if (scoped) {
    return (
      <>
        {recent.length > 0 && results(recent, copy.recent)}
        {searching && hits.length > 0 && results(hits, copy.group)}
        {searching && hits.length === 0 && (
          <p className='px-4 py-6 text-center text-[13px] text-foreground-subtle'>
            {copy.noResults}
          </p>
        )}
        {!searching && pagesGroup}
      </>
    );
  }

  const privacy = byId('privacy-mode');
  const theme = byId('theme');
  const ai = byId('ai-enabled');
  const aiOn = Boolean(ai && readEntry(saved, ai));

  return (
    <>
      <CommandGroup heading={copy.quickGroup}>
        {privacy && (
          <CommandItem
            value={`${copy.togglePrivate} private mode blur hide screen share`}
            onSelect={() => change(privacy, readEntry(saved, privacy) === 'off' ? 'blur' : 'off')}
          >
            <FaEyeSlash />
            <span>{copy.togglePrivate}</span>
            <CommandShortcut>{valueOf(privacy)}</CommandShortcut>
          </CommandItem>
        )}
        {theme && (
          <CommandItem
            value={`${copy.switchTheme} theme dark light system appearance`}
            onSelect={() => onChoiceFor(theme)}
          >
            <FaAdjust />
            <span>{copy.switchTheme}</span>
            <CommandShortcut>{valueOf(theme)}</CommandShortcut>
          </CommandItem>
        )}
        {ai && (
          <CommandItem
            value={`${aiOn ? copy.aiOff : copy.aiOn} ai llm model enable disable`}
            onSelect={() => change(ai, !aiOn)}
          >
            <FaMagic />
            <span>{aiOn ? copy.aiOff : copy.aiOn}</span>
          </CommandItem>
        )}
      </CommandGroup>
      {searching && hits.length > 0 && results(hits, copy.group)}
      {searching && pagesGroup}
    </>
  );
}
