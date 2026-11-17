import { createFileRoute } from '@tanstack/react-router';

import { shortcutLabel } from '@/lib/platform';

import { COPY, SHORTCUTS } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/keyboard')({ component: KeyboardPage });

function KeyboardPage() {
  const copy = COPY.settings.keyboard;
  const rows = [
    { title: copy.commandMenu, shortcut: SHORTCUTS.commandMenu },
    { title: copy.toggleSidebar, shortcut: SHORTCUTS.toggleSidebar },
    { title: copy.back, shortcut: SHORTCUTS.back },
    { title: copy.forward, shortcut: SHORTCUTS.forward },
    ...(import.meta.env.DEV ? [{ title: copy.devToolbar, shortcut: SHORTCUTS.devToolbar }] : [])
  ];
  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsGroup>
        {rows.map((row) => (
          <SettingsRow key={row.title} title={row.title}>
            <kbd className='rounded-md bg-secondary px-2 py-0.5 font-mono text-xs text-foreground-muted'>
              {shortcutLabel(row.shortcut)}
            </kbd>
          </SettingsRow>
        ))}
      </SettingsGroup>
    </SettingsPage>
  );
}
