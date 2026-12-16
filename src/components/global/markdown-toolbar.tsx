import { type Editor } from '@tiptap/react';
import {
  FaBold,
  FaCode,
  FaItalic,
  FaListOl,
  FaListUl,
  FaPaperclip,
  FaQuoteRight,
  FaTable
} from 'react-icons/fa';

import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

type ToolbarButtonProps = {
  label: string;
  active?: boolean;
  disabled?: boolean;
  className?: string;
  onClick: () => void;
  children: React.ReactNode;
};

function ToolbarButton({
  label,
  active,
  disabled,
  className,
  onClick,
  children
}: ToolbarButtonProps) {
  return (
    <button
      type='button'
      aria-label={label}
      data-tip={label}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        'grid size-7 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-white/8 hover:text-foreground',
        active && 'bg-white/10 text-foreground',
        className
      )}
    >
      {children}
    </button>
  );
}

type ToolbarProps = {
  editor: Editor;
  onAttach: () => void;
  attachTip: string;
  attachOff: boolean;
  attachBlocked: boolean;
};

export function Toolbar({ editor, onAttach, attachTip, attachOff, attachBlocked }: ToolbarProps) {
  const copy = COPY.editor;
  return (
    <div className='flex items-center gap-0.5'>
      <ToolbarButton
        label={copy.bold}
        active={editor.isActive('bold')}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <FaBold size={11} />
      </ToolbarButton>
      <ToolbarButton
        label={copy.italic}
        active={editor.isActive('italic')}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <FaItalic size={11} />
      </ToolbarButton>
      <ToolbarButton
        label={copy.code}
        active={editor.isActive('code')}
        onClick={() => editor.chain().focus().toggleCode().run()}
      >
        <FaCode size={11} />
      </ToolbarButton>
      <span className='mx-1 h-4 w-px bg-white/10' />
      <ToolbarButton
        label={copy.bulletList}
        active={editor.isActive('bulletList')}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <FaListUl size={11} />
      </ToolbarButton>
      <ToolbarButton
        label={copy.numberedList}
        active={editor.isActive('orderedList')}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <FaListOl size={11} />
      </ToolbarButton>
      <ToolbarButton
        label={copy.quote}
        active={editor.isActive('blockquote')}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      >
        <FaQuoteRight size={11} />
      </ToolbarButton>
      <ToolbarButton
        label={copy.table}
        active={editor.isActive('table')}
        onClick={() =>
          editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
        }
      >
        <FaTable size={11} />
      </ToolbarButton>
      <span className='flex-1' />
      <ToolbarButton
        label={attachTip}
        disabled={attachOff}
        className={attachBlocked ? 'opacity-50' : undefined}
        onClick={onAttach}
      >
        <FaPaperclip size={11} />
      </ToolbarButton>
    </div>
  );
}
