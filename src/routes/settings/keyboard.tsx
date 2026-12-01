import { useEffect, useState } from 'react';

import { createFileRoute } from '@tanstack/react-router';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';
import { keysFromEvent, keysLabel, useShortcuts, type ShortcutId } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';

import { COPY, SHORTCUTS } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/keyboard')({ component: KeyboardPage });

const IDS = (Object.keys(COPY.commandMenu.shortcutNames) as ShortcutId[]).filter(
  (id) => id !== 'devToolbar' || import.meta.env.DEV
);

function KeyboardPage() {
  const copy = COPY.settings.keyboard;
  const { keys, label, overrides, preset } = useShortcuts();
  const [, setPreset] = useSetting('shortcutPreset');
  const [, setOverrides] = useSetting('shortcutOverrides');
  const [recording, setRecording] = useState<ShortcutId | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  // While a row is recording, the next combination becomes its shortcut. Escape cancels.
  useEffect(() => {
    if (!recording) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        setRecording(null);
        setConflict(null);
        return;
      }
      const combo = keysFromEvent(event);
      if (!combo) return;
      const taken = IDS.find((id) => id !== recording && keys(id) === combo);
      if (taken) {
        setConflict(copy.taken(COPY.commandMenu.shortcutNames[taken]));
        return;
      }
      setOverrides({ ...overrides, [recording]: combo });
      setRecording(null);
      setConflict(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recording, keys, overrides, setOverrides, copy]);

  const customised = Object.keys(overrides).length > 0;
  return (
    <SettingsPage
      title={copy.title}
      description={copy.description}
      actions={
        customised ? (
          <Button variant='secondary' size='sm' onClick={() => setOverrides({})}>
            {copy.resetAll}
          </Button>
        ) : undefined
      }
    >
      <SettingsGroup>
        <SettingsRow settingId='shortcut-preset' title={copy.preset} hint={copy.presetHint}>
          <SelectField
            aria-label={copy.preset}
            value={preset}
            onValueChange={setPreset}
            options={(['default', 'vim', 'gitlab'] as const).map((id) => ({
              value: id,
              label: copy.presets[id]
            }))}
          />
        </SettingsRow>
      </SettingsGroup>
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={copy.search}
        className='max-w-xs'
      />
      <SettingsGroup>
        {IDS.filter((id) =>
          COPY.commandMenu.shortcutNames[id].toLowerCase().includes(query.trim().toLowerCase())
        ).map((id) => {
          const active = recording === id;
          return (
            <SettingsRow
              key={id}
              settingId={`shortcut-${id}`}
              title={COPY.commandMenu.shortcutNames[id]}
              hint={active ? (conflict ?? copy.pressKeys) : undefined}
            >
              {overrides[id] && !active && (
                <Button
                  variant='ghost'
                  size='sm'
                  onClick={() => {
                    const next = { ...overrides };
                    delete next[id];
                    setOverrides(next);
                  }}
                >
                  {copy.reset}
                </Button>
              )}
              <button
                type='button'
                onClick={() => {
                  setConflict(null);
                  setRecording(active ? null : id);
                }}
                data-tip={copy.change}
                className={cn(
                  'min-w-16 rounded-md bg-secondary px-2.5 py-1 font-mono text-xs text-foreground-muted transition-colors hover:text-foreground',
                  active && 'text-foreground ring-1 ring-info',
                  overrides[id] && !active && 'text-foreground'
                )}
              >
                {active ? copy.recording : label(id)}
              </button>
            </SettingsRow>
          );
        })}
      </SettingsGroup>
      <p className='text-xs text-foreground-subtle'>
        {copy.defaultsNote(keysLabel(SHORTCUTS.commandMenu.keys))}
      </p>
    </SettingsPage>
  );
}
