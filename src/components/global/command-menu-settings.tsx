import { useMemo } from 'react';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FaAdjust, FaArrowLeft, FaChevronRight, FaEyeSlash, FaMagic } from 'react-icons/fa';

import { CommandGroup, CommandItem, CommandShortcut } from '@/components/ui/command';
import {
  useOpenSetting,
  useOpenSettingsPage,
  useSettingEntries,
  useSettingsPages
} from '@/hooks/use-open-setting';
import { settingsQuery } from '@/lib/queries';
import { SETTINGS_PAGE_BY_ID, type SettingEntry } from '@/lib/settings-registry';
import { searchItems } from '@/lib/settings-search';
import { canChangeInline, describeValue, readEntry, writeEntry } from '@/lib/settings-values';

import { COPY } from '@/constants';

type Props = {
  query: string;
  /** The choice setting whose options are shown, or null for the normal list. */
  choiceFor: SettingEntry | null;
  onChoiceFor: (entry: SettingEntry | null) => void;
  /** Close the menu, for a setting that is changed on its own page. */
  onClose: () => void;
  /** Say what changed, in the footer, where a screen reader reads it too. */
  announce: (text: string) => void;
};

const MAX_HITS = 8;

/**
 * Settings inside the command menu. A switch flips on Enter, a choice opens its options, and any
 * other setting opens its page with the row lit. The menu stays open after a change, so the new
 * value shows on the row.
 */
export function CommandSettings({ query, choiceFor, onChoiceFor, onClose, announce }: Props) {
  const copy = COPY.commandMenu.settings;
  const client = useQueryClient();
  const { data: saved } = useQuery(settingsQuery);
  const entries = useSettingEntries();
  const pages = useSettingsPages();
  const openSetting = useOpenSetting();
  const openPage = useOpenSettingsPage();
  const byId = (id: string) => entries.find((entry) => entry.id === id);

  const hits = useMemo(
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
        MAX_HITS
      ).map((hit) => hit.item.entry),
    [entries, query]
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

  const privacy = byId('privacy-mode');
  const theme = byId('theme');
  const ai = byId('ai-enabled');
  const aiOn = Boolean(ai && readEntry(saved, ai));
  const searching = query.trim() !== '';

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
      {searching && hits.length > 0 && (
        <CommandGroup heading={copy.group}>
          {hits.map((entry) => {
            const control = entry.control;
            const page = SETTINGS_PAGE_BY_ID.get(entry.page);
            const Icon = page?.icon;
            const inline = canChangeInline(entry);
            return (
              <CommandItem
                key={entry.id}
                forceMount
                value={`setting ${entry.id}`}
                onSelect={() => select(entry)}
              >
                {Icon && <Icon />}
                <span className='min-w-0 flex-1 truncate'>{entry.title}</span>
                <span className='shrink-0 text-xs text-foreground-subtle'>{page?.title}</span>
                {(control.kind === 'toggle' || control.kind === 'choice') && (
                  <span className='shrink-0 rounded bg-surface-3 px-1.5 py-0.5 text-[11px] text-foreground-muted'>
                    {valueOf(entry)}
                  </span>
                )}
                {inline && control.kind === 'choice' && (
                  <FaChevronRight size={10} className='text-foreground-subtle' />
                )}
              </CommandItem>
            );
          })}
        </CommandGroup>
      )}
      {searching && (
        <CommandGroup heading={copy.pagesGroup}>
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
                <span>{copy.openPage(page.title)}</span>
              </CommandItem>
            );
          })}
        </CommandGroup>
      )}
    </>
  );
}
