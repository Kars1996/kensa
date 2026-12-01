import { usePrivate } from '@/components/global/private';
import { useAsset } from '@/hooks/use-asset';
import { initials } from '@/lib/people';
import { cn } from '@/lib/utils';

type Props = {
  name: string;
  /** With the host and the picture address, the picture loads through the core. */
  instanceId?: number;
  src?: string | null;
  size?: number;
  className?: string;
};

/** A round avatar. It shows the picture when it loads, and the person's initials until then. */
export function Avatar({ name, instanceId, src, size = 24, className }: Props) {
  const loaded = useAsset(instanceId, src);
  const picture = src?.startsWith('data:') ? src : loaded;
  const privacy = usePrivate('avatar');
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden rounded-full bg-secondary font-medium text-foreground-muted ring-1 ring-white/8',
        privacy === 'blur' && 'kensa-private',
        className
      )}
    >
      {privacy === 'hide' ? null : picture ? (
        <img src={picture} alt='' className='size-full object-cover' draggable={false} />
      ) : (
        initials(name)
      )}
    </span>
  );
}
