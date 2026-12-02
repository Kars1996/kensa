import { useEffect } from 'react';

import { useQueryClient } from '@tanstack/react-query';

import { useSetting } from '@/hooks/use-setting';
import { commands } from '@/lib/ipc';
import { notificationsQuiet, notifyPlain, read, write } from '@/lib/notify';
import { reminderTime } from '@/lib/personal-model';

import { COPY, PERSONAL_COPY } from '@/constants';

const CHECK_MS = 60_000;
/** A todo that came due longer ago than this is not announced. It is only marked, so it stays quiet. */
const STALE_MS = 24 * 3_600_000;

/**
 * A desktop notification when a todo comes due. It is off until the user turns it on. A todo is
 * announced once for the date it had; changing its date announces it again. The notify helper
 * keeps quiet during quiet hours and while paused, and the todo then waits for the next check.
 */
export function usePersonalReminders() {
  const queryClient = useQueryClient();
  const [on] = useSetting('personalRemind');
  useEffect(() => {
    if (!on) return;
    let stopped = false;
    const check = async () => {
      const todos = await commands.personalListTodos(false).catch(() => []);
      // In quiet hours or while paused nothing is announced or marked, so it comes after.
      if (stopped || notificationsQuiet(queryClient)) return;
      const hour = read(queryClient, 'snoozeHour');
      const reminded = read(queryClient, 'personalReminded');
      const now = Date.now();
      const due = todos.filter((todo) => todo.due && reminderTime(todo.due, hour) <= now);
      const fresh = due.filter((todo) => reminded[String(todo.id)] !== todo.due);
      if (fresh.length === 0) return;
      const loud = fresh.filter((todo) => now - reminderTime(todo.due ?? '', hour) < STALE_MS);
      if (loud.length > 0) {
        // A system notification cannot blur, so with privacy on it says only that something is due.
        const covered = read(queryClient, 'privacyMode') !== 'off';
        const first = loud[0];
        await notifyPlain(
          queryClient,
          loud.length > 1 ? PERSONAL_COPY.reminder.many(loud.length) : PERSONAL_COPY.reminder.title,
          covered
            ? COPY.privacy.notification.body
            : [first.body, first.scopeLabel].filter(Boolean).join('\n')
        );
      }
      // Dropping ids of todos that are gone or done keeps the saved map small.
      const live = new Set(todos.map((todo) => String(todo.id)));
      const next = Object.fromEntries(Object.entries(reminded).filter(([id]) => live.has(id)));
      for (const todo of fresh) if (todo.due) next[String(todo.id)] = todo.due;
      write(queryClient, 'personalReminded', next);
    };
    void check();
    const timer = setInterval(() => void check(), CHECK_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [on, queryClient]);
}
