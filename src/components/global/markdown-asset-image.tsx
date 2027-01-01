import Image from '@tiptap/extension-image';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';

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

export const AssetImage = Image.extend<ImageOptions & { inline: boolean }>({
  addOptions() {
    return { ...this.parent?.(), instanceId: 0, projectId: 0, projectPath: '' } as never;
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  }
});

/**
 * The starter kit for an editor with inline pictures. The stock paragraph takes a picture that is
 * alone on its line out of the paragraph. The document then refuses it, as an inline picture needs
 * a paragraph around it.
 */
export const InlineImageStarterKit = StarterKit.extend({
  addExtensions() {
    return (this.parent?.() ?? []).map((extension) =>
      extension.name === 'paragraph'
        ? extension.extend({
            parseMarkdown(token, helpers) {
              const tokens = token.tokens ?? [];
              if (tokens.length === 1 && tokens[0].type === 'image') {
                return helpers.createNode('paragraph', undefined, helpers.parseInline(tokens));
              }
              return this.parent?.(token, helpers) ?? [];
            }
          })
        : extension
    );
  }
});
