import { useCallback, useEffect, useState } from 'react';

import { createFileRoute } from '@tanstack/react-router';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';
import {
  conflictsOf,
  isSequence,
  keysFromEvent,
  keysLabel,
  shortcutScope,
  useShortcuts,
  type ShortcutId,
  type ShortcutScope
} from '@/lib/shortcuts';
import { cn } from '@/lib/utils';

import { COPY, SHORTCUTS } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/keyboard')({ component: KeyboardPage });

const NAMES = COPY.commandMenu.shortcutNames;
const IDS = (Object.keys(NAMES) as ShortcutId[]).filter(
  (id) => id !== 'devToolbar' || import.meta.env.DEV
);
const SCOPES: ShortcutScope[] = ['global', 'repo', 'review', 'issues'];

function KeyboardPage() {
  const copy = COPY.settings.keyboard;
  const { keys, label, overrides, preset } = useShortcuts();
  const [, setPreset] = useSetting('shortcutPreset');
  const [, setOverrides] = useSetting('shortcutOverrides');
  const [recording, setRecording] = useState<ShortcutId | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [firstPress, setFirstPress] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const record = useCallback((id: ShortcutId | null) => {
    setRecording(id);
    setFirstPress(null);
    setConflict(null);
  }, []);

  // While a row is recording, the next combination becomes its shortcut. Escape cancels. A shortcut
  // of two presses takes two plain keys, or one combination.
  useEffect(() => {
    if (!recording) return;
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        record(null);
        return;
      }
      const press = keysFromEvent(event);
      if (!press) return;
      if (isSequence(recording) && !firstPress && !press.includes('+')) {
        setFirstPress(press);
        setConflict(null);
        return;
      }
      const combo = firstPress ? `${firstPress}>${press}` : press;
      setFirstPress(null);
      const taken = conflictsOf(recording, IDS, (id) => (id === recording ? combo : keys(id)));
      if (taken.length > 0) {
        setConflict(copy.taken(taken.map((id) => NAMES[id]).join(', ')));
        return;
      }
      setOverrides({ ...overrides, [recording]: combo });
      record(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recording, firstPress, record, keys, overrides, setOverrides, copy]);

  // A match is on the name of the action, the keys as shown, or the words of the screen it is for.
  const needle = query.trim().toLowerCase();
  const matches = (id: ShortcutId) =>
    needle === '' ||
    NAMES[id].toLowerCase().includes(needle) ||
    label(id).toLowerCase().replace(/\s/g, '').includes(needle.replace(/\s/g, '')) ||
    copy.groups[shortcutScope(id)].toLowerCase().includes(needle);

  const customised = Object.keys(overrides).length > 0;
  const shown = SCOPES.map((scope) => ({
    scope,
    ids: IDS.filter((id) => shortcutScope(id) === scope && matches(id))
  })).filter((group) => group.ids.length > 0);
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
        aria-label={copy.search}
        className='max-w-xs'
      />
      {shown.length === 0 && <p className='text-[13px] text-foreground-subtle'>{copy.noMatch}</p>}
      {shown.map(({ scope, ids }) => (
        <SettingsGroup key={scope} title={copy.groups[scope]}>
          {ids.map((id) => {
            const active = recording === id;
            const shares = conflictsOf(id, IDS, keys);
            const hint = active
              ? (conflict ?? copy.pressKeys)
              : shares.length > 0
                ? copy.sharedWith(shares.map((other) => NAMES[other]).join(', '))
                : undefined;
            return (
              <SettingsRow key={id} settingId={`shortcut-${id}`} title={NAMES[id]} hint={hint}>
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
                  onClick={() => record(active ? null : id)}
                  data-recording-keys={active || undefined}
                  data-tip={copy.change}
                  className={cn(
                    'min-w-16 rounded-md bg-secondary px-2.5 py-1 font-mono text-xs text-foreground-muted transition-colors hover:text-foreground',
                    active && 'text-foreground ring-1 ring-info',
                    overrides[id] && !active && 'text-foreground',
                    shares.length > 0 && !active && 'ring-1 ring-warning/70'
                  )}
                >
                  {active
                    ? firstPress
                      ? copy.recordingNext(keysLabel(firstPress))
                      : copy.recording
                    : label(id)}
                </button>
              </SettingsRow>
            );
          })}
        </SettingsGroup>
      ))}
      <p className='text-xs text-foreground-subtle'>
        {copy.defaultsNote(keysLabel(SHORTCUTS.commandMenu.keys))} {copy.printNote}
      </p>
    </SettingsPage>
  );
}
