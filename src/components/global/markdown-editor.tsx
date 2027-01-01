import { useEffect, useRef, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import Placeholder from '@tiptap/extension-placeholder';
import { TableKit } from '@tiptap/extension-table';
import { Markdown as MarkdownExtension } from '@tiptap/markdown';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { FaAt, FaCode, FaPaperclip } from 'react-icons/fa';

import { MarkdownTableTools } from '@/components/global/markdown-table-tools';
import {
  createMention,
  mentionNode,
  type MentionState
} from '@/components/global/mention-extension';
import { MentionPopup } from '@/components/global/mention-popup';
import { UploadNotice } from '@/components/global/upload-notice';
import { useEditorUploads, type CustomUpload } from '@/hooks/use-editor-uploads';
import { hostOf } from '@/lib/hosts';
import { instancesQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { AssetImage, InlineImageStarterKit } from './markdown-asset-image';
import { Toolbar } from './markdown-toolbar';

type Props = {
  /** The starting markdown. The editor keeps its own copy after that. */
  value: string;
  onChange: (markdown: string) => void;
  instanceId: number;
  projectId: number;
  projectPath: string;
  placeholder?: string;
  className?: string;
  /** Enter calls this, as in a chat box. Shift+Enter still starts a new line. */
  onSubmit?: () => void;
  /** Buttons shown at the right of the bar under the text. */
  actions?: React.ReactNode;
  /**
   * `full` has the whole formatting bar. `composer` is the comment box of the design: a picture,
   * the text, and a slim bar of three tools. `reply` is one line with a clip and a send button.
   */
  variant?: 'full' | 'composer' | 'reply' | 'bare';
  /** The picture of the person writing, for the composer and the reply. */
  avatar?: React.ReactNode;
  /** Escape calls this, to close a reply. */
  onEscape?: () => void;
  /** Ctrl or Cmd with Enter calls this, for boxes where plain Enter starts a new line. */
  onModEnter?: () => void;
  /** Extra tools for the composer bar. `insert` puts markdown at the cursor. */
  tools?: (insert: (markdown: string) => void) => React.ReactNode;
  /**
   * The request the text belongs to. Azure DevOps attaches a file to its pull request, so it needs
   * the number.
   */
  iid?: number;
  /**
   * Where a pasted, dropped or attached file goes. Without it the file goes to the host of the
   * request through `uploadAttachment`. An issue editor passes the upload of its own host.
   */
  upload?: CustomUpload;
  /**
   * Hands the caller a function that opens the file chooser, once the editor is there. The `bare`
   * variant has no bar of its own, so the page puts its own clip where it wants.
   */
  onAttachReady?: (open: () => void) => void;
  /** Called with how many files are uploading, so a page can show it where it likes. */
  onUploading?: (count: number) => void;
};

/**
 * A markdown editor. It shows formatting as you type. Paste or drop a file, or press the clip,
 * and Kensa uploads it to the host and puts its markdown in the text. See `HOSTS[kind].uploads`.
 */
export function MarkdownEditor({
  value,
  onChange,
  instanceId,
  projectId,
  projectPath,
  placeholder,
  className,
  onSubmit,
  actions,
  variant = 'full',
  avatar,
  onEscape,
  onModEnter,
  tools,
  iid,
  upload: customUpload,
  onAttachReady,
  onUploading
}: Props) {
  const fileInput = useRef<HTMLInputElement>(null);
  // `@` opens a list of people of the host the text belongs to. A personal note has no host.
  const { data: instances = [] } = useQuery(instancesQuery);
  const instance = instances.find((item) => item.id === instanceId);
  const hostKind = instance ? hostOf(instance).kind : null;
  const hostRef = useRef(hostKind);
  const [mention, setMention] = useState<MentionState | null>(null);
  const mentionRef = useRef(mention);
  const mentionKeys = useRef<(event: KeyboardEvent) => boolean>(() => false);
  // What the mention extension calls into. It is made once, with the editor.
  const [mentionBridge] = useState(() => ({
    host: () => hostRef.current,
    // A render updates the editor, and the editor then reports the same word again. Keeping the old
    // state for it stops that from going round for ever.
    onState: (next: MentionState | null) =>
      setMention((old) =>
        old?.query === next?.query && old?.from === next?.from && old?.to === next?.to ? old : next
      )
  }));
  const editorRef = useRef<Editor | null>(null);
  // The editor is made once, so it reads the latest handler through a ref.
  const submitRef = useRef<(() => void) | undefined>(undefined);
  const escapeRef = useRef(onEscape);
  const modEnterRef = useRef<(() => void) | undefined>(undefined);

  const files = useEditorUploads({
    instanceId,
    projectId,
    iid,
    custom: customUpload,
    onUploaded: (markdown) => {
      const live = editorRef.current;
      if (!live) return;
      // In a table cell the pictures go at the cursor, on one line, so the table stays a table.
      if (live.isActive('table')) {
        live.chain().focus().insertContent(markdown.join(' '), { contentType: 'markdown' }).run();
        return;
      }
      for (const item of markdown) {
        // Each goes after the last one. A picture that was just added is selected, so adding over it
        // would replace it.
        live.chain().focus('end').insertContent(`${item}\n\n`, { contentType: 'markdown' }).run();
      }
    }
  });
  // The editor is made once, so it reads the latest upload through a ref.
  const uploadRef = useRef(files.upload);
  const { rootRef, pending, dragging } = files;
  const uploading = pending.length > 0;
  useEffect(() => {
    uploadRef.current = files.upload;
    hostRef.current = hostKind;
    mentionRef.current = mention;
    escapeRef.current = onEscape;
    // A file that is still going up is not in the text yet, so the keys wait for it.
    submitRef.current = onSubmit && (() => !uploading && onSubmit());
    modEnterRef.current = onModEnter && (() => !uploading && onModEnter());
  });

  const editor = useEditor({
    extensions: [
      InlineImageStarterKit,
      MarkdownExtension,
      // Cells hold inline text only, so a table round-trips as GFM. Tab and Shift+Tab move between cells.
      TableKit.configure({ table: { resizable: false } }),
      Placeholder.configure({ placeholder: placeholder ?? COPY.editor.placeholder }),
      // Inline, so a picture can sit inside a table cell.
      AssetImage.configure({ instanceId, projectId, projectPath, inline: true } as never),
      createMention(mentionBridge)
    ],
    content: value,
    contentType: 'markdown',
    shouldRerenderOnTransaction: true,
    onUpdate: ({ editor: updated }) => onChange(updated.getMarkdown()),
    editorProps: {
      handleKeyDown: (_view, event) => {
        // The open `@` list comes first, so Enter picks a person and does not send the text.
        if (mentionKeys.current(event)) return true;
        if (event.key === 'Escape' && mentionRef.current) return false;
        if (event.key === 'Escape' && escapeRef.current) {
          escapeRef.current();
          return true;
        }
        if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && modEnterRef.current) {
          modEnterRef.current();
          return true;
        }
        const submit = submitRef.current;
        if (event.key !== 'Enter' || event.shiftKey || event.isComposing || !submit) return false;
        // Inside a list or a code block Enter keeps its normal job.
        const inside = editorRef.current;
        if (
          inside?.isActive('bulletList') ||
          inside?.isActive('orderedList') ||
          inside?.isActive('table') ||
          inside?.isActive('codeBlock')
        ) {
          return false;
        }
        event.preventDefault();
        submit();
        return true;
      },
      handlePaste: (_view, event) => {
        const clipboard = event.clipboardData;
        const pasted = Array.from(clipboard?.files ?? []);
        // Excel and Word put a picture of the text beside the text itself. The text is what counts.
        const written = clipboard?.getData('text/html') && clipboard.getData('text/plain').trim();
        if (pasted.length === 0 || written) return false;
        event.preventDefault();
        void uploadRef.current(pasted);
        return true;
      },
      // In the app a drop arrives as paths through the native drop event. This is the browser path.
      handleDrop: (_view, event) => {
        const dropped = Array.from(event.dataTransfer?.files ?? []);
        if (dropped.length === 0) return false;
        event.preventDefault();
        void uploadRef.current(dropped);
        return true;
      }
    }
  });

  // Keep the live editor. A copy taken at creation can be one that React has since replaced.
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  const popup = hostKind && (
    <MentionPopup
      state={mention}
      host={hostKind}
      instanceId={instanceId}
      projectPath={projectPath}
      onKeys={(handler) => {
        mentionKeys.current = handler;
      }}
      onPick={(person) => {
        const live = editorRef.current;
        if (!live || !mention) return;
        live
          .chain()
          .focus()
          .insertContentAt({ from: mention.from, to: mention.to }, [
            mentionNode(hostKind, person),
            { type: 'text', text: ' ' }
          ])
          .run();
      }}
    />
  );

  const fileField = (
    <input
      ref={fileInput}
      type='file'
      multiple
      hidden
      onChange={(event) => {
        void files.upload(Array.from(event.target.files ?? []));
        event.target.value = '';
      }}
    />
  );
  const onAttach = () => void files.attach(() => fileInput.current?.click());
  const onAttachRef = useRef(onAttach);
  useEffect(() => {
    onAttachRef.current = onAttach;
  });
  useEffect(() => {
    onAttachReady?.(() => onAttachRef.current());
  }, [onAttachReady]);
  useEffect(() => {
    onUploading?.(pending.length);
  }, [onUploading, pending.length]);
  const attach = (
    <button
      type='button'
      aria-label={files.tip}
      data-tip={files.tip}
      disabled={files.disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onAttach}
      className={cn(
        'grid size-8 place-items-center rounded-lg text-foreground-subtle transition-colors hover:bg-white/8 hover:text-foreground',
        files.blocked && 'opacity-50'
      )}
    >
      <FaPaperclip size={13} />
    </button>
  );
  const notice = (
    <UploadNotice
      pending={pending}
      asking={files.asking}
      branch={files.branch}
      onEnable={files.enable}
      onDismiss={files.dismiss}
    />
  );
  // A drag over the editor lights its ring, so the drop target is clear.
  const dropRing = dragging && 'ring-2 ring-info/60';

  if (variant === 'bare') {
    return (
      <div ref={rootRef} className={cn(dropRing, className)}>
        <EditorContent editor={editor} className='kensa-editor kensa-editor-bare' />
        {editor && (
          <MarkdownTableTools editor={editor} onImage={onAttach} imageOff={files.disabled} />
        )}
        {fileField}
        {popup}
      </div>
    );
  }

  if (variant === 'reply') {
    return (
      <div ref={rootRef} className={className}>
        <div
          className={cn(
            'flex items-center gap-3 rounded-2xl bg-white/[0.03] px-3 py-2 ring-1 ring-white/8 transition-shadow focus-within:ring-ring/50',
            dropRing
          )}
        >
          {avatar}
          <EditorContent
            editor={editor}
            className='kensa-editor kensa-editor-line min-w-0 flex-1'
          />
          {attach}
          {actions}
          {fileField}
          {popup}
        </div>
        {notice}
      </div>
    );
  }

  if (variant === 'composer') {
    return (
      <div
        ref={rootRef}
        className={cn(
          'rounded-2xl bg-white/[0.03] ring-1 ring-white/8 transition-shadow focus-within:ring-ring/50',
          dropRing,
          className
        )}
      >
        <div className='flex gap-3 px-3 pt-3'>
          <span className='shrink-0 pt-0.5'>{avatar}</span>
          <EditorContent
            editor={editor}
            className='kensa-editor kensa-editor-line min-w-0 flex-1 pt-1.5'
          />
        </div>
        {notice}
        {editor && (
          <MarkdownTableTools editor={editor} onImage={onAttach} imageOff={files.disabled} />
        )}
        <div className='flex items-center gap-1 px-3 pt-2 pb-2.5'>
          {attach}
          <button
            type='button'
            aria-label={COPY.editor.mention}
            data-tip={COPY.editor.mention}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => editor?.chain().focus().insertContent('@').run()}
            className='grid size-8 place-items-center rounded-lg text-foreground-subtle transition-colors hover:bg-white/8 hover:text-foreground'
          >
            <FaAt size={13} />
          </button>
          <button
            type='button'
            aria-label={COPY.editor.code}
            data-tip={COPY.editor.code}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => editor?.chain().focus().toggleCode().run()}
            className={cn(
              'grid size-8 place-items-center rounded-lg text-foreground-subtle transition-colors hover:bg-white/8 hover:text-foreground',
              editor?.isActive('code') && 'bg-white/10 text-foreground'
            )}
          >
            <FaCode size={13} />
          </button>
          {tools?.((markdown) =>
            editor?.chain().focus().insertContent(markdown, { contentType: 'markdown' }).run()
          )}
          <span className='flex-1' />
          {actions}
        </div>
        {fileField}
        {popup}
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      className={cn(
        'overflow-hidden rounded-2xl bg-well ring-1 ring-white/8 transition-shadow focus-within:ring-ring/50',
        dropRing,
        className
      )}
    >
      <EditorContent editor={editor} className='kensa-editor px-4 pt-3 pb-1' />
      {notice}
      {editor && (
        <MarkdownTableTools editor={editor} onImage={onAttach} imageOff={files.disabled} />
      )}
      <div className='flex items-center gap-2 px-2 pt-1 pb-2'>
        {editor && (
          <Toolbar
            editor={editor}
            onAttach={onAttach}
            attachTip={files.tip}
            attachOff={files.disabled}
            attachBlocked={files.blocked}
          />
        )}
        <span className='flex-1' />
        {actions}
      </div>
      {fileField}
      {popup}
    </div>
  );
}
