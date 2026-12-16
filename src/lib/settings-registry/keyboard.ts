import { COPY } from '@/constants';

import { choice, action } from './helpers';
import type { SettingEntry } from './types';

const keyboard = COPY.settings.keyboard;
const SHORTCUT_NAMES = COPY.commandMenu.shortcutNames;

const shortcutEntries: SettingEntry[] = (
  Object.keys(SHORTCUT_NAMES) as Array<keyof typeof SHORTCUT_NAMES>
)
  .filter((id) => id !== 'devToolbar' || import.meta.env.DEV)
  .map((id) =>
    action(
      {
        id: `shortcut-${id}`,
        title: SHORTCUT_NAMES[id],
        hint: keyboard.change,
        keywords: ['shortcut', 'key', 'hotkey', 'binding', 'rebind'],
        page: 'keyboard'
      },
      'shortcutOverrides'
    )
  );

export const KEYBOARD_ENTRIES: SettingEntry[] = [
  // Keyboard
  choice(
    'shortcutPreset',
    (['default', 'vim', 'gitlab'] as const).map((value) => ({
      value,
      label: keyboard.presets[value]
    })),
    {
      id: 'shortcut-preset',
      title: keyboard.preset,
      hint: keyboard.presetHint,
      keywords: ['shortcuts', 'keys', 'vim', 'keybindings', 'hotkeys', 'preset'],
      page: 'keyboard'
    }
  ),
  ...shortcutEntries
];
