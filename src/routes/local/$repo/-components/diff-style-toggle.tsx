import { useSetting } from '@/hooks/use-setting';
import { cn } from '@/lib/utils';

const STYLES = ['unified', 'split'] as const;

/** The design's segmented control. It switches every diff between one column and two. */
export function DiffStyleToggle() {
  const [diffStyle, setDiffStyle] = useSetting('diffStyle');
  return (
    <div className='inline-flex gap-0.5 rounded-[10px] bg-well p-[3px] ring-1 ring-white/7'>
      {STYLES.map((style) => (
        <button
          key={style}
          type='button'
          onClick={() => setDiffStyle(style)}
          className={cn(
            'h-[26px] rounded-[7px] px-3 text-[12.5px] font-medium text-foreground-muted capitalize transition-colors hover:text-foreground',
            diffStyle === style &&
              'bg-secondary text-foreground shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-white)_6%,transparent),inset_0_1px_0_color-mix(in_srgb,var(--color-white)_6%,transparent)]'
          )}
        >
          {style}
        </button>
      ))}
    </div>
  );
}
