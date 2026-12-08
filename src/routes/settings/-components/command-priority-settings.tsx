import { FaArrowDown, FaArrowUp } from 'react-icons/fa';

import { toast } from '@/components/global/toaster';
import { Button } from '@/components/ui/button';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';
import {
  DEFAULT_PRIORITY,
  PRIORITIES,
  RANKED_GROUPS,
  moveGroup,
  orderGroups,
  priorityOf,
  type Priority
} from '@/lib/command-priority';
import { useShortcuts } from '@/lib/shortcuts';

import { COMMAND_COPY } from '@/constants';

import { SettingsGroup, SettingsRow } from './settings-page';

/** The Command menu section: a priority and an order for each group, marked items and a reset. */
export function CommandPrioritySettings() {
  const copy = COMMAND_COPY.settings;
  const [config, setConfig] = useSetting('commandPriority');
  const { label } = useShortcuts();
  const groups = orderGroups(RANKED_GROUPS, config);
  const marked = Object.entries(config.items);
  const options = PRIORITIES.map((value) => ({ value, label: COMMAND_COPY.priorities[value] }));
  const setPriority = (group: string, value: Priority) =>
    setConfig({ ...config, groups: { ...config.groups, [group]: value } });
  // The saved order is the list as shown, so a move is relative to what the person sees.
  const move = (group: string, delta: -1 | 1) =>
    setConfig({ ...config, order: moveGroup(groups, { ...config, order: groups }, group, delta) });
  return (
    <SettingsGroup title={copy.group} description={copy.groupHint}>
      <div data-setting-id='command-priority-groups' className='flex flex-col gap-1 px-4 py-3'>
        <p className='text-[13px] font-medium'>{copy.groupsTitle}</p>
        <p className='field-hint'>{copy.groupsHint}</p>
        <ul className='mt-2 flex flex-col gap-1.5'>
          {groups.map((group, index) => {
            const name = COMMAND_COPY.groupNames[group as keyof typeof COMMAND_COPY.groupNames];
            return (
              <li key={group} className='flex items-center gap-2'>
                <span className='min-w-0 flex-1 truncate text-[13px]'>{name}</span>
                <SelectField
                  aria-label={copy.priorityLabel(name)}
                  value={priorityOf(config, group)}
                  onValueChange={(value) => setPriority(group, value)}
                  options={options}
                  className='min-w-32'
                />
                <Button
                  variant='ghost'
                  size='sm'
                  aria-label={copy.moveUp(name)}
                  disabled={
                    priorityOf(config, groups[index - 1] ?? '') !== priorityOf(config, group) ||
                    index === 0
                  }
                  onClick={() => move(group, -1)}
                >
                  <FaArrowUp />
                </Button>
                <Button
                  variant='ghost'
                  size='sm'
                  aria-label={copy.moveDown(name)}
                  disabled={
                    index === groups.length - 1 ||
                    priorityOf(config, groups[index + 1]) !== priorityOf(config, group)
                  }
                  onClick={() => move(group, 1)}
                >
                  <FaArrowDown />
                </Button>
              </li>
            );
          })}
        </ul>
      </div>
      <div data-setting-id='command-priority-items' className='flex flex-col gap-1 px-4 py-3'>
        <p className='text-[13px] font-medium'>{copy.itemsTitle}</p>
        <p className='field-hint'>
          {copy.itemsHint(
            label('commandPin'),
            label('commandBoost'),
            label('commandLower'),
            label('commandHide')
          )}
        </p>
        {marked.length === 0 ? (
          <p className='mt-2 text-xs text-foreground-subtle'>{copy.itemsNone}</p>
        ) : (
          <ul className='mt-2 flex flex-col gap-1.5'>
            {marked.map(([id, item]) => (
              <li key={id} className='flex items-center gap-2'>
                <span className='min-w-0 flex-1 truncate text-[13px]'>{item.title}</span>
                <span className='rounded bg-surface-3 px-1.5 py-0.5 text-[11px] text-foreground-muted'>
                  {COMMAND_COPY.marks[item.mark]}
                </span>
                <Button
                  variant='ghost'
                  size='sm'
                  aria-label={copy.undoItem(item.title)}
                  onClick={() => {
                    const items = { ...config.items };
                    delete items[id];
                    setConfig({ ...config, items });
                  }}
                >
                  {copy.undo}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <SettingsRow settingId='command-priority-reset' title={copy.resetTitle} hint={copy.resetHint}>
        <Button
          variant='secondary'
          size='sm'
          onClick={() => {
            setConfig(DEFAULT_PRIORITY);
            toast(copy.resetDone);
          }}
        >
          {copy.resetButton}
        </Button>
      </SettingsRow>
    </SettingsGroup>
  );
}
