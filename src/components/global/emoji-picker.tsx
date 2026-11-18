import { useMemo, useState } from 'react';

import { EMOJI, GITHUB_REACTIONS } from '@/lib/emoji';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

/**
 * Every emoji GitLab accepts, searchable by name and by what it means. GitHub only has eight
 * reactions, so there it shows those.
 */
export function EmojiPicker({
  github,
  chosen,
  onPick
}: {
  github: boolean;
  /** Names the user has already used on this comment. They show ringed. */
  chosen: string[];
  onPick: (name: string) => void;
}) {
  const [query, setQuery] = useState('');
  const list = useMemo(() => {
    const pool = github ? EMOJI.filter((emoji) => GITHUB_REACTIONS.includes(emoji.name)) : EMOJI;
    const needle = query.trim().toLowerCase().replace(/^:|:$/g, '');
    if (needle === '') return pool;
    return pool.filter((emoji) => emoji.name.includes(needle) || emoji.words.includes(needle));
  }, [github, query]);
  return (
    <div className='flex flex-col'>
      <input
        autoFocus
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={COPY.review.searchEmoji}
        className='h-10 w-full bg-transparent px-3 text-[13px] shadow-[inset_0_-1px_0_color-mix(in_srgb,var(--color-white)_7%,transparent)] outline-none placeholder:text-foreground-subtle'
      />
      <div className='grid max-h-[220px] grid-cols-8 gap-0.5 overflow-y-auto p-1.5'>
        {list.map((emoji) => (
          <button
            key={emoji.name}
            type='button'
            data-tip={`:${emoji.name}:`}
            onClick={() => onPick(emoji.name)}
            className={cn(
              'grid size-8 place-items-center rounded-md text-[17px] transition-colors hover:bg-white/8',
              chosen.includes(emoji.name) && 'bg-info/15 ring-1 ring-info/40'
            )}
          >
            {emoji.glyph}
          </button>
        ))}
        {list.length === 0 && (
          <p className='col-span-8 px-2 py-6 text-center text-xs text-foreground-subtle'>
            {COPY.review.noEmoji}
          </p>
        )}
      </div>
    </div>
  );
}
