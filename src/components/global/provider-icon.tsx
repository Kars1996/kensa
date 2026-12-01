import { useResolvedTheme } from '@/hooks/use-theme';
import { cn } from '@/lib/utils';

// The logos come from svgl. GitHub's is black, so it has a light version for the dark theme.
const FILES = import.meta.glob('../../assets/providers/*.svg', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>;

const urlOf = (name: string) => FILES[`../../assets/providers/${name}.svg`];

/** The logo of GitHub or GitLab. */
export function ProviderIcon({
  kind,
  size = 16,
  className
}: {
  kind: 'github' | 'gitlab' | 'azure';
  size?: number;
  className?: string;
}) {
  const light = useResolvedTheme() === 'light';
  const url = (!light && urlOf(`${kind}-dark`)) || urlOf(kind);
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
