import { splitByRanges, type Range } from '@/lib/settings-search';

/** A text with the parts that matched a search marked. */
export function Highlighted({ text, ranges }: { text: string; ranges: Range[] }) {
  if (ranges.length === 0) return <>{text}</>;
  return (
    <>
      {splitByRanges(text, ranges).map((part, index) =>
        part.mark ? (
          <mark key={index} className='rounded-[3px] bg-info/25 text-foreground'>
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        )
      )}
    </>
  );
}
