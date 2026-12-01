import { useCallback, useEffect, useRef, useState } from 'react';

import Image from '@tiptap/extension-image';
import Placeholder from '@tiptap/extension-placeholder';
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
  FaQuoteRight
} from 'react-icons/fa';

import { commands, describeError } from '@/lib/ipc';
import { useShellActions } from '@/lib/shell-context';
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

function toBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.readAsDataURL(file);
  });
}

type ToolbarButtonProps = {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
};

function ToolbarButton({ label, active, onClick, children }: ToolbarButtonProps) {
  return (
    <button
      type='button'
      aria-label={label}
      data-tip={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        'grid size-7 place-items-center rounded-md text-foreground-subtle transition-colors hover:bg-white/8 hover:text-foreground',
        active && 'bg-white/10 text-foreground'
      )}
    >
      {children}
    </button>
  );
}

function Toolbar({ editor, onAttach }: { editor: Editor; onAttach: () => void }) {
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
      <span className='flex-1' />
      <ToolbarButton label={copy.attach} onClick={onAttach}>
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
   * Where a pasted, dropped or attached file goes. Without it the file is uploaded to the GitLab
   * project. An issue editor passes the upload of its own host.
   */
  upload?: (fileName: string, dataBase64: string) => Promise<{ markdown: string }>;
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
 * and Kensa uploads it to the project with the GitLab API and puts it in the text.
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
  upload: uploadFile,
  onAttachReady,
  onUploading
}: Props) {
  const { showError } = useShellActions();
  const [uploading, setUploading] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const editorRef = useRef<Editor | null>(null);
  // The editor is made once, so it reads the latest handler through a ref.
  const submitRef = useRef(onSubmit);
  const escapeRef = useRef(onEscape);
  const modEnterRef = useRef(onModEnter);
  const uploadRef = useRef(uploadFile);
  useEffect(() => {
    submitRef.current = onSubmit;
    escapeRef.current = onEscape;
    modEnterRef.current = onModEnter;
    uploadRef.current = uploadFile;
  });

  const upload = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;
      setUploading((count) => count + files.length);
      // Send them all at once, then add them in the order they were chosen.
      const results = await Promise.all(
        files.map(async (file) => {
          try {
            const name = file.name || 'file';
            const data = await toBase64(file);
            const custom = uploadRef.current;
            return custom
              ? await custom(name, data)
              : await commands.uploadFile(instanceId, projectId, name, data);
          } catch (error) {
            showError(COPY.editor.uploadFailed, describeError(error));
            return null;
          } finally {
            setUploading((count) => count - 1);
          }
        })
      );
      const editor = editorRef.current;
      if (!editor) {
        showError(COPY.editor.uploadFailed, COPY.editor.editorGone);
        return;
      }
      for (const uploaded of results) {
        if (!uploaded) continue;
        // Each goes after the last one. A picture that was just added is selected, and adding
        // over it would replace it, which is why only one of several used to stay.
        editor
          .chain()
          .focus('end')
          .insertContent(`${uploaded.markdown}\n\n`, { contentType: 'markdown' })
          .run();
      }
    },
    [instanceId, projectId, showError]
  );

  const editor = useEditor({
    extensions: [
      StarterKit,
      MarkdownExtension,
      Placeholder.configure({ placeholder: placeholder ?? COPY.editor.placeholder }),
      AssetImage.configure({ instanceId, projectId, projectPath } as never)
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
          inside?.isActive('codeBlock')
        ) {
          return false;
        }
        event.preventDefault();
        submit();
        return true;
      },
      handlePaste: (_view, event) => {
        const files = Array.from(event.clipboardData?.files ?? []);
        if (files.length === 0) return false;
        event.preventDefault();
        void upload(files);
        return true;
      },
      handleDrop: (_view, event) => {
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (files.length === 0) return false;
        event.preventDefault();
        void upload(files);
        return true;
      }
    }
  });

  // Keep the live editor. A copy taken at creation can be one that React has since replaced.
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  const fileField = (
    <input
      ref={fileInput}
      type='file'
      multiple
      hidden
      onChange={(event) => {
        void upload(Array.from(event.target.files ?? []));
        event.target.value = '';
      }}
    />
  );
  useEffect(() => {
    onAttachReady?.(() => fileInput.current?.click());
  }, [onAttachReady]);
  useEffect(() => {
    onUploading?.(uploading);
  }, [onUploading, uploading]);
  const attach = (
    <button
      type='button'
      aria-label={COPY.editor.attach}
      data-tip={COPY.editor.attach}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => fileInput.current?.click()}
      className='grid size-8 place-items-center rounded-lg text-foreground-subtle transition-colors hover:bg-white/8 hover:text-foreground'
    >
      <FaPaperclip size={13} />
    </button>
  );

  if (variant === 'bare') {
    return (
      <div className={className}>
        <EditorContent editor={editor} className='kensa-editor kensa-editor-bare' />
        {fileField}
      </div>
    );
  }

  if (variant === 'reply') {
    return (
      <div
        className={cn(
          'flex items-center gap-3 rounded-2xl bg-white/[0.03] px-3 py-2 ring-1 ring-white/8 transition-shadow focus-within:ring-ring/50',
          className
        )}
      >
        {avatar}
        <EditorContent editor={editor} className='kensa-editor kensa-editor-line min-w-0 flex-1' />
        {uploading > 0 && (
          <span className='text-xs text-foreground-subtle'>{COPY.editor.uploading}</span>
        )}
        {attach}
        {actions}
        {fileField}
      </div>
    );
  }

  if (variant === 'composer') {
    return (
      <div
        className={cn(
          'rounded-2xl bg-white/[0.03] ring-1 ring-white/8 transition-shadow focus-within:ring-ring/50',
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
        {uploading > 0 && (
          <p className='px-4 pt-1 text-xs text-foreground-subtle'>{COPY.editor.uploading}</p>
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
      </div>
    );
  }

  return (
    <div
      className={cn(
        'overflow-hidden rounded-2xl bg-well ring-1 ring-white/8 transition-shadow focus-within:ring-ring/50',
        className
      )}
    >
      <EditorContent editor={editor} className='kensa-editor px-4 pt-3 pb-1' />
      {uploading > 0 && (
        <p className='px-4 pb-1 text-xs text-foreground-subtle'>{COPY.editor.uploading}</p>
      )}
      <div className='flex items-center gap-2 px-2 pt-1 pb-2'>
        {editor && <Toolbar editor={editor} onAttach={() => fileInput.current?.click()} />}
        <span className='flex-1' />
        {actions}
      </div>
      {fileField}
    </div>
  );
}
