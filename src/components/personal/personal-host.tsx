import { useNavigate } from '@tanstack/react-router';
import { useHotkeys } from 'react-hotkeys-hook';

import { openQuickAdd } from '@/hooks/use-personal-place';
import { usePersonalReminders } from '@/hooks/use-personal-reminders';
import { useShortcuts } from '@/lib/shortcuts';

import { QuickAddDialog } from './quick-add-dialog';

/**
 * The parts of personal notes that live outside a page: the T key that adds a todo to the place
 * you are on, Shift+T that opens all your todos, the add dialog, and the due reminders. It is
 * mounted once, in the shell.
 */
export function PersonalHost() {
  const navigate = useNavigate();
  const { keys } = useShortcuts();
  useHotkeys(keys('personalAddTodo'), () => openQuickAdd('todo'), { preventDefault: true });
  useHotkeys(keys('personalOpenTodos'), () => void navigate({ to: '/todos' }), {
    preventDefault: true
  });
  usePersonalReminders();
  return <QuickAddDialog />;
}
