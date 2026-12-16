import { useEffect, useRef, useState } from 'react';

import { useQuery } from '@tanstack/react-query';
import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
import { TableKit } from '@tiptap/extension-table';
import { Markdown as MarkdownExtension } from '@tiptap/markdown';
import {
  EditorContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type Editor,
  type NodeViewProps
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import {
  FaAt,
  FaBold,
  FaCode,
  FaItalic,
  FaListOl,
  FaListUl,
  FaPaperclip,
  FaQuoteRight,
  FaTable
} from 'react-icons/fa';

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

import { MarkdownImage } from './markdown';

type ImageOptions = { instanceId: number; projectId: number; projectPath: string };

/** A picture node that shows files from GitLab. The saved markdown keeps the original address. */
function ImageView({ node, extension }: NodeViewProps) {
  const options = extension.options as ImageOptions;
  return (
    <NodeViewWrapper as='span' className='inline-block'>
      <MarkdownImage
        src={node.attrs.src as string}
        alt={node.attrs.alt as string | undefined}
        instanceId={options.instanceId}
        projectId={options.projectId}
        projectPath={options.projectPath}
      />
    </NodeViewWrapper>
  );
}

const AssetImage = Image.extend<ImageOptions & { inline: boolean }>({
  addOptions() {
    return { ...this.parent?.(), instanceId: 0, projectId: 0, projectPath: '' } as never;
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  }
});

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

function Toolbar({ editor, onAttach, attachTip, attachOff, attachBlocked }: ToolbarProps) {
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
  const mentionKeys = useRef<(event: KeyboardEvent) => boolean>(() => false);
  // What the mention extension calls into. It is made once, with the editor.
  const [mentionBridge] = useState(() => ({
    host: () => hostRef.current,
    onState: setMention,
    onKey: (event: KeyboardEvent) => mentionKeys.current(event)
  }));
  const editorRef = useRef<Editor | null>(null);
  // The editor is made once, so it reads the latest handler through a ref.
  const submitRef = useRef(onSubmit);
  const escapeRef = useRef(onEscape);
  const modEnterRef = useRef(onModEnter);
  useEffect(() => {
    hostRef.current = hostKind;
    submitRef.current = onSubmit;
    escapeRef.current = onEscape;
    modEnterRef.current = onModEnter;
  });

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
        // Each goes after the last one. A picture that was just added is selected, and adding
        // over it would replace it, which is why only one of several used to stay.
        live.chain().focus('end').insertContent(`${item}\n\n`, { contentType: 'markdown' }).run();
      }
    }
  });
  // The editor is made once, so it reads the latest upload through a ref.
  const uploadRef = useRef(files.upload);
  useEffect(() => {
    uploadRef.current = files.upload;
  });
  const { rootRef, pending, dragging } = files;

  const editor = useEditor({
    extensions: [
      StarterKit,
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
        const pasted = Array.from(event.clipboardData?.files ?? []);
        if (pasted.length === 0) return false;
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
  const pendingCount = files.pending.length;
  useEffect(() => {
    onUploading?.(pendingCount);
  }, [onUploading, pendingCount]);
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
      <div className={className}>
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
