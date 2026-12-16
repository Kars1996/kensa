import { useState } from 'react';

import { createFileRoute } from '@tanstack/react-router';

import { clamp } from '@/lib/utils';
import { SelectField } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useSetting } from '@/hooks/use-setting';

import { COPY } from '@/constants';
import type { FileCategory } from '@/constants/flags';

import { SettingsGroup, SettingsPage } from './-components/settings-page';

export const Route = createFileRoute('/settings/categories')({ component: CategoriesPage });

const copy = COPY.settings.categories;

/** One category: a name, what Kensa does with it, and its patterns, one per line. */
function CategoryRow({
  category,
  onChange
}: {
  category: FileCategory;
  onChange: (next: FileCategory) => void;
}) {
  // Typing edits this copy. The setting saves when the box loses focus.
  const [text, setText] = useState(category.patterns.join('\n'));
  const info = copy.names[category.id];
  const [behavior, setBehavior] = useSetting('categoryBehavior');
  return (
    <div data-setting-id={`category-${category.id}`} className='flex flex-col gap-2 px-4 py-3'>
      <div className='flex items-baseline gap-3'>
        <p className='text-[13px] font-medium'>{info.title}</p>
        <p className='flex-1 text-xs text-foreground-subtle'>{info.hint}</p>
        <SelectField
          aria-label={copy.behavior}
          value={behavior[category.id] ?? 'show'}
          onValueChange={(value) => setBehavior({ ...behavior, [category.id]: value })}
          options={(['show', 'collapse', 'hide'] as const).map((id) => ({
            value: id,
            label: copy.behaviors[id]
          }))}
        />
      </div>
      <Textarea
        rows={clamp(text.split('\n').length, 2, 6)}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onBlur={() =>
          onChange({
            ...category,
            patterns: text
              .split('\n')
              .map((pattern) => pattern.trim())
              .filter(Boolean)
          })
        }
        className='resize-none bg-inset font-mono text-[12.5px]'
      />
    </div>
  );
}

function CategoriesPage() {
  const [categories, setCategories] = useSetting('fileCategories');
  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsGroup settingId='file-categories'>
        {categories.map((category) => (
          <CategoryRow
            key={category.id}
            category={category}
            onChange={(next) =>
              setCategories(categories.map((item) => (item.id === next.id ? next : item)))
            }
          />
        ))}
      </SettingsGroup>
    </SettingsPage>
  );
}
