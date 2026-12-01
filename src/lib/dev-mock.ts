import { mockIPC, mockWindows } from '@tauri-apps/api/mocks';

/**
 * Development only. Opening the app in a plain browser with `?fixtures` in the address gives the
 * shell just enough of a core to draw the Issues screens on sample data. Settings live in memory.
 */
export function installBrowserMock() {
  const settings: Record<string, string> = {
    onboardingCompletedAt: '1',
    issuesFixtures: 'true'
  };
  mockWindows('main');
  mockIPC(
    (command, args) => {
      const payload = (args ?? {}) as { key?: string; value?: string };
      if (command === 'get_settings') return { ...settings };
      if (command === 'set_setting' && payload.key !== undefined) {
        settings[payload.key] = payload.value ?? '';
        return null;
      }
      if (command.startsWith('plugin:event|listen')) return 0;
      if (command.startsWith('plugin:')) return null;
      return [];
    },
    { shouldMockEvents: true }
  );
}
