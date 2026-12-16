import type { Editor } from '@tiptap/react';
import {
  FaColumns,
  FaImage,
  FaMinus,
  FaPlus,
  FaRegTrashAlt,
  FaTable,
  FaToggleOn
} from 'react-icons/fa';

import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

type ToolProps = {
  label: string;
  disabled?: boolean;
  danger?: boolean;
  onClick: () => void;
  children: React.ReactNode;
};

function Tool({ label, disabled, danger, onClick, children }: ToolProps) {
  return (
    <button
      type='button'
      aria-label={label}
      data-tip={label}
      disabled={disabled}
      // Keep the cursor in its cell while a button is pressed.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        'flex h-6 items-center gap-1 rounded-md px-1.5 text-[11.5px] text-foreground-muted transition-colors',
        'hover:bg-white/8 hover:text-foreground disabled:pointer-events-none disabled:opacity-40',
        danger && 'hover:text-negative'
      )}
    >
      {children}
    </button>
  );
}

const divider = <span className='mx-0.5 h-4 w-px bg-white/10' />;

type Props = {
  editor: Editor;
  /** Opens the file chooser. A picture then goes into the cell where the cursor is. */
  onImage: () => void;
  imageOff?: boolean;
};

/**
 * The bar for a table. It shows while the cursor is inside one. Rows and columns are added next
 * to the cell with the cursor, and Tab in the last cell adds a row by itself.
 */
export function MarkdownTableTools({ editor, onImage, imageOff }: Props) {
  if (!editor.isActive('table')) return null;
  const copy = COPY.editor.tableTools;
  const run = (command: (chain: ReturnType<Editor['chain']>) => { run: () => boolean }) =>
    command(editor.chain().focus()).run();
  const can = editor.can();
  return (
    <div
      role='toolbar'
      aria-label={copy.label}
      className='flex flex-wrap items-center gap-0.5 border-t border-white/8 px-2 py-1.5'
    >
      <FaTable size={11} className='mx-1 text-foreground-subtle' />
      <Tool label={copy.rowAbove} onClick={() => run((c) => c.addRowBefore())}>
        <FaPlus size={9} />
        {copy.rowAboveShort}
      </Tool>
      <Tool label={copy.rowBelow} onClick={() => run((c) => c.addRowAfter())}>
        <FaPlus size={9} />
        {copy.rowBelowShort}
      </Tool>
      <Tool label={copy.columnBefore} onClick={() => run((c) => c.addColumnBefore())}>
        <FaPlus size={9} />
        {copy.columnBeforeShort}
      </Tool>
      <Tool label={copy.columnAfter} onClick={() => run((c) => c.addColumnAfter())}>
        <FaPlus size={9} />
        {copy.columnAfterShort}
      </Tool>
      {divider}
      <Tool
        label={copy.deleteRow}
        disabled={!can.deleteRow()}
        onClick={() => run((c) => c.deleteRow())}
      >
        <FaMinus size={9} />
        {copy.rowShort}
      </Tool>
      <Tool
        label={copy.deleteColumn}
        disabled={!can.deleteColumn()}
        onClick={() => run((c) => c.deleteColumn())}
      >
        <FaMinus size={9} />
        <FaColumns size={10} />
      </Tool>
      {divider}
      <Tool label={copy.headerRow} onClick={() => run((c) => c.toggleHeaderRow())}>
        <FaToggleOn size={11} />
        {copy.headerShort}
      </Tool>
      <Tool label={copy.image} disabled={imageOff} onClick={onImage}>
        <FaImage size={11} />
        {copy.imageShort}
      </Tool>
      <span className='flex-1' />
      <Tool label={copy.deleteTable} danger onClick={() => run((c) => c.deleteTable())}>
        <FaRegTrashAlt size={10} />
      </Tool>
    </div>
  );
}
