import Image from '@tiptap/extension-image';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';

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
