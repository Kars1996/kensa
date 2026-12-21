import { isValidElement, type ReactNode } from 'react';

import { useQuery } from '@tanstack/react-query';
import { openUrl } from '@tauri-apps/plugin-opener';
import ReactMarkdown, { defaultUrlTransform, type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

import { IssueMention } from '@/components/global/issue-mention';
import { useLightbox, type LightboxImage } from '@/components/global/lightbox';
import { MarkdownTable, MarkdownTd, MarkdownTh } from '@/components/global/markdown-table';
import { hiddenText, usePrivate } from '@/components/global/private';
import { RowMenu } from '@/components/global/row-menu';
import { VideoPlayer } from '@/components/global/video-player';
import { useAsset } from '@/hooks/use-asset';
import { isVideo, useMediaSrc } from '@/hooks/use-media';
import { hostOf } from '@/lib/hosts';
import { ISSUE_LINK_SCHEME, linkIssueMentions } from '@/lib/issues-model';
import { MENTION_LINK_SCHEME, linkMentions } from '@/lib/mention-model';
import { nameOfMention } from '@/lib/mention-names';
import { instancesQuery } from '@/lib/queries';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

/**
 * GitLab writes `/uploads/…` for a file in the project. The real address has the project path
 * in front. Other paths that start with a slash are already complete.
 */
function resolveGitlabPath(src: string, projectPath: string) {
  if (src.startsWith('/uploads/')) return `/${projectPath}${src}`;
  return src;
}

/**
 * GitLab lets a picture carry a size: `![x](/uploads/a/b.png){width=648 height=210}`.
 * Markdown does not know that block, so it would show as text. Drop it.
 */
function stripImageAttributes(source: string) {
  return source.replace(/(!\[[^\]]*\]\([^)]*\))\{[^}]*\}/g, '$1');
}

type ImageProps = {
  src?: string;
  alt?: string;
  instanceId: number;
  projectId: number;
  projectPath: string;
  /** Every picture in the same text, so the arrows in the viewer can step through them. */
  gallery?: LightboxImage[];
};

/** A picture in markdown. Pictures on the host load through the core, with the token. */
export function MarkdownImage({
  src,
  alt,
  instanceId,
  projectId,
  projectPath,
  gallery
}: ImageProps) {
  const { open, activeId } = useLightbox();
  const { data: instances = [] } = useQuery(instancesQuery);
  const baseUrl = instances.find((instance) => instance.id === instanceId)?.baseUrl ?? '';
  const resolved = src ? resolveGitlabPath(src, projectPath) : '';
  const onHost = resolved.startsWith('/') || (baseUrl !== '' && resolved.startsWith(baseUrl));
  const video = isVideo(resolved);
  const loaded = useAsset(
    onHost && !video ? instanceId : undefined,
    onHost && !video ? resolved : null,
    projectId
  );
  const media = useMediaSrc(
    onHost && video ? instanceId : undefined,
    onHost && video ? resolved : null,
    projectId
  );
  if (video) {
    const source = onHost ? media : resolved;
    if (source === undefined) {
      return <span className='inline-block h-40 w-72 animate-pulse rounded-xl bg-secondary' />;
    }
    if (!source) {
      return (
        <span className='my-1 inline-block rounded-md bg-secondary px-2 py-1 text-xs text-foreground-subtle'>
          {alt || COPY.editor.imageUnavailable}
        </span>
      );
    }
    return <VideoPlayer src={source} title={alt} />;
  }
  const shown = onHost ? loaded : resolved;
  if (shown === undefined) {
    return <span className='inline-block h-24 w-40 animate-pulse rounded-lg bg-secondary' />;
  }
  if (!shown) {
    // GitLab would not give the picture. Show its name, so the text is not lost.
    return (
      <span className='my-1 inline-block rounded-md bg-secondary px-2 py-1 text-xs text-foreground-subtle'>
        {alt || COPY.editor.imageUnavailable}
      </span>
    );
  }
  const images = gallery?.length ? gallery : [{ resolved, alt: alt ?? '' }];
  const index = Math.max(
    0,
    images.findIndex((image) => image.resolved === resolved)
  );
  return (
    <img
      src={shown}
      alt={alt ?? ''}
      onClick={(event) =>
        open({
          images,
          index,
          instanceId,
          projectId,
          origin: event.currentTarget.getBoundingClientRect()
        })
      }
      className={cn(
        'my-2 max-h-96 max-w-full cursor-zoom-in rounded-lg',
        activeId === resolved && 'opacity-0'
      )}
    />
  );
}

type Props = {
  source: string;
  instanceId: number;
  projectId: number;
  projectPath: string;
  className?: string;
  /** Draws fenced code blocks, for example with syntax colours. `language` is the fence tag. */
  renderCode?: (code: string, language: string) => ReactNode;
};

/** The text and fence tag of the `<code>` inside a fenced block, when it is one. */
function fencedCode(children: ReactNode) {
  if (!isValidElement<{ className?: string; children?: ReactNode }>(children)) return null;
  const { className, children: code } = children.props;
  if (typeof code !== 'string') return null;
  return { code: code.replace(/\n$/, ''), language: className?.replace(/^language-/, '') ?? '' };
}

/** Read-only markdown with GitHub-style tables and task lists. No raw HTML is rendered. */
export function Markdown({
  source,
  instanceId,
  projectId,
  projectPath,
  className,
  renderCode
}: Props) {
  const privacy = usePrivate('body');
  const { data: instances = [] } = useQuery(instancesQuery);
  const instance = instances.find((item) => item.id === instanceId);
  const baseUrl = instance?.baseUrl ?? '';
  // Only hosts whose `#12` cannot be a request get it turned into a link to the issue.
  const stripped = stripImageAttributes(source);
  const withIssues = hostOf(instance).issueMark ? linkIssueMentions(stripped) : stripped;
  // People become chips. A personal note has no host, so its `@` stays plain text.
  const hostKind = instance ? hostOf(instance).kind : null;
  const text = hostKind
    ? linkMentions(withIssues, hostKind, (key) => nameOfMention(hostKind, key))
    : withIssues;
  const gallery = [...text.matchAll(/!\[([^\]]*)\]\(([^)\s]+)/g)].map((match) => ({
    resolved: resolveGitlabPath(match[2], projectPath),
    alt: match[1]
  }));
  const components: Components = {
    img: ({ src, alt }) => (
      <MarkdownImage
        src={typeof src === 'string' ? src : undefined}
        alt={alt}
        instanceId={instanceId}
        projectId={projectId}
        projectPath={projectPath}
        gallery={gallery}
      />
    ),
    a: ({ href, children }) =>
      href?.startsWith(MENTION_LINK_SCHEME) ? (
        <span className='rounded bg-info/15 px-1 text-info'>{children}</span>
      ) : href?.startsWith(ISSUE_LINK_SCHEME) ? (
        <IssueMention instanceId={instanceId} id={Number(href.slice(ISSUE_LINK_SCHEME.length))}>
          {children}
        </IssueMention>
      ) : // A link to a video file plays it, as GitLab does.
      href && isVideo(href) ? (
        <MarkdownImage
          src={href}
          alt={typeof children === 'string' ? children : undefined}
          instanceId={instanceId}
          projectId={projectId}
          projectPath={projectPath}
        />
      ) : (
        <RowMenu
          items={() => [
            {
              label: COPY.menus.openLink,
              onSelect: () =>
                href && void openUrl(href.startsWith('/') ? `${baseUrl}${href}` : href)
            },
            {
              label: COPY.menus.copyLink,
              onSelect: () =>
                href &&
                void navigator.clipboard.writeText(
                  href.startsWith('/') ? `${baseUrl}${href}` : href
                )
            }
          ]}
        >
          <a
            href={href}
            onClick={(event) => {
              event.preventDefault();
              if (!href) return;
              void openUrl(href.startsWith('/') ? `${baseUrl}${href}` : href);
            }}
            className='text-info underline-offset-2 hover:underline'
          >
            {children}
          </a>
        </RowMenu>
      ),
    p: ({ children }) => <p className='my-2 first:mt-0 last:mb-0'>{children}</p>,
    h1: ({ children }) => <h1 className='mt-4 mb-2 text-lg font-semibold'>{children}</h1>,
    h2: ({ children }) => <h2 className='mt-4 mb-2 text-base font-semibold'>{children}</h2>,
    h3: ({ children }) => <h3 className='mt-3 mb-1.5 text-sm font-semibold'>{children}</h3>,
    ul: ({ children }) => <ul className='my-2 list-disc pl-5'>{children}</ul>,
    ol: ({ children }) => <ol className='my-2 list-decimal pl-5'>{children}</ol>,
    li: ({ children }) => <li className='my-0.5'>{children}</li>,
    blockquote: ({ children }) => (
      <blockquote className='my-2 border-l-2 border-line-strong pl-3 text-foreground-subtle'>
        {children}
      </blockquote>
    ),
    code: ({ children, className: codeClass }) => (
      <code
        className={cn(
          'rounded bg-secondary px-1 py-0.5 font-mono text-[12.5px]',
          codeClass && 'block bg-transparent p-0'
        )}
      >
        {children}
      </code>
    ),
    pre: ({ children }) => {
      const fenced = renderCode ? fencedCode(children) : null;
      if (renderCode && fenced) {
        return <div className='my-2'>{renderCode(fenced.code, fenced.language)}</div>;
      }
      return (
        <pre className='my-2 overflow-x-auto rounded-lg bg-well p-3 ring-1 ring-line'>
          {children}
        </pre>
      );
    },
    table: MarkdownTable,
    th: MarkdownTh,
    td: MarkdownTd,
    hr: () => <hr className='my-4 border-line-strong' />
  };
  if (privacy === 'hide') {
    return (
      <div className={cn('text-[13.5px] leading-6', className)}>
        <span aria-hidden className='kensa-private-hidden'>
          {hiddenText('body')}
        </span>
      </div>
    );
  }
  return (
    <div
      className={cn(
        'text-[13.5px] leading-6 text-foreground-muted',
        privacy === 'blur' && 'kensa-private',
        className
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={components}
        urlTransform={(url) =>
          url.startsWith(ISSUE_LINK_SCHEME) || url.startsWith(MENTION_LINK_SCHEME)
            ? url
            : defaultUrlTransform(url)
        }
      >
        {text}
      </ReactMarkdown>
    </div>
  );
}
