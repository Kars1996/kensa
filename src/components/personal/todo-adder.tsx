import { useRef, useState } from 'react';

import { FaPlus } from 'react-icons/fa';

import { cn } from '@/lib/utils';

import { PERSONAL_COPY } from '@/constants';

import { ScopePicker } from './scope-picker';
import { useAddItem, type AddContext } from './use-add-item';

/**
 * The line that adds a todo: type, press Enter, and it is saved and the box is ready for the next.
 * The place the todo goes to shows at the right and can be changed.
 */
export function TodoAdder({
  context,
  placeholder,
  autoFocus,
  className
}: {
  context: AddContext;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const { target, setTarget, add } = useAddItem(context);
  const submit = () => {
    const body = text.trim();
    if (!body) return;
    setText('');
    void add('todo', body);
    input.current?.focus();
  };
  return (
    <div
      className={cn(
        'flex h-8 items-center gap-2 rounded-lg bg-surface-1 px-2.5 ring-1 ring-line transition-shadow focus-within:ring-ring/60',
        className
      )}
    >
      <FaPlus size={10} className='shrink-0 text-foreground-subtle' />
      <input
        ref={input}
        autoFocus={autoFocus}
        value={text}
        aria-label={PERSONAL_COPY.card.addTodo}
        placeholder={placeholder ?? PERSONAL_COPY.card.addTodoPlaceholder}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          // The page has single-key shortcuts. Keys typed here are text.
          event.stopPropagation();
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) submit();
          if (event.key === 'Escape') {
            if (text) setText('');
            else input.current?.blur();
          }
        }}
        className='min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-foreground-subtle'
      />
      {(context.refs.length > 0 || text) && (
        <ScopePicker
          target={target}
          refs={context.refs}
          onPick={setTarget}
          hereFirst={!context.general}
        />
      )}
    </div>
  );
}
