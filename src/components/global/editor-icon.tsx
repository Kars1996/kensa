import { useResolvedTheme } from '@/hooks/use-theme';
import { cn } from '@/lib/utils';

// The logos come from svgl. A logo with a light and a dark version has both files.
const FILES = import.meta.glob('../../assets/editors/*.svg', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>;

const urlOf = (name: string) => FILES[`../../assets/editors/${name}.svg`];

/** The logo of an editor, or `null` for one with no logo, such as a custom command. */
export function EditorIcon({
  editor,
  size = 20,
  className
}: {
  editor: string;
  size?: number;
  className?: string;
}) {
  const light = useResolvedTheme() === 'light';
  const url = (!light && urlOf(`${editor}-dark`)) || urlOf(editor);
  if (!url) return null;
  return (
    <img
      src={url}
      alt=''
      width={size}
      height={size}
      draggable={false}
      className={cn('shrink-0 object-contain', className)}
    />
  );
}
