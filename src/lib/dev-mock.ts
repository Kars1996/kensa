import { mockIPC, mockWindows } from '@tauri-apps/api/mocks';

/**
 * Development only. Opening the app in a plain browser with `?fixtures` in the address gives the
 * shell just enough of a core to draw the Issues screens on sample data. Settings live in memory.
 */
const SAMPLE_ME = {
  id: 'p-me',
  name: 'Sam Rivera',
  username: 'sam.rivera@example.com',
  avatarUrl: null
};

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
      // Sample mode answers issues from `issues-fixtures.ts`. These only keep a stray call from
      // crashing a screen that expects a page or one issue instead of a list.
      if (command === 'list_issues' || command === 'refresh_issues') {
        return { issues: [], total: 0, me: SAMPLE_ME, fetchedAt: Date.now() };
      }
      if (command.startsWith('plugin:event|listen')) return 0;
      if (command.startsWith('plugin:')) return null;
      return [];
    },
    { shouldMockEvents: true }
  );
}
