import type { ReactNode } from 'react';

import { createFileRoute } from '@tanstack/react-router';

import { Toggle } from '@/components/global/toggle';
import { SelectField } from '@/components/ui/select';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { useOnboardingSetting } from './-components/dry-run';
import { OnboardingStep } from './-components/onboarding-step';

export const Route = createFileRoute('/onboarding/preferences')({ component: PreferencesStep });

const copy = COPY.onboarding.preferences;

// A card is a small picture of the choice with its name under it. The chosen one is ringed in
// violet, the others have a hairline.
const RING_ON =
  '0 0 0 1.5px var(--foreground), 0 0 0 5px color-mix(in srgb, var(--foreground) 14%, transparent)';
const RING_OFF = '0 0 0 1px color-mix(in srgb, var(--color-white) 10%, transparent)';

function Card({
  label,
  selected,
  onSelect,
  children
}: {
  label: string;
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type='button'
      role='radio'
      aria-checked={selected}
      onClick={onSelect}
      className='flex flex-col gap-2 text-left outline-none'
    >
      <span
        className='block overflow-hidden rounded-[10px] transition-shadow duration-200'
        style={{ boxShadow: selected ? RING_ON : RING_OFF }}
      >
        {children}
      </span>
      <span
        className={cn(
          'text-center text-[13px] transition-colors',
          selected ? 'font-semibold' : 'text-foreground-muted'
        )}
      >
        {label}
      </span>
    </button>
  );
}

/** A tiny window: a sidebar of bars and a column of lines, two of them changed. */
function ThemeThumb({ bg, side, bar }: { bg: string; side: string; bar: string }) {
  const bars = (color: string) => (
    <>
      {[0.9, 0.45, 0.45, 0.45].map((opacity, index) => (
        <span key={index} className='h-1 rounded-sm' style={{ background: color, opacity }} />
      ))}
    </>
  );
  return (
    <span className='flex h-[92px]' style={{ background: bg }}>
      <span
        className='flex w-[30%] flex-col gap-[5px] px-[7px] py-2.5'
        style={{ background: side }}
      >
        {bars(bar)}
      </span>
      <span className='flex flex-1 flex-col gap-[5px] p-2.5'>
        <span className='h-[5px] w-[70%] rounded-[3px]' style={{ background: bar }} />
        <span className='h-[5px] w-[90%] rounded-[3px] bg-[rgba(92,201,138,.6)]' />
        <span className='h-[5px] w-[60%] rounded-[3px] bg-[rgba(242,139,155,.6)]' />
        <span className='h-[5px] w-[80%] rounded-[3px]' style={{ background: bar }} />
      </span>
    </span>
  );
}

function DiffThumb({ split }: { split?: boolean }) {
  const rows = (kinds: string[]) => (
    <span className='flex flex-1 flex-col gap-1'>
      {kinds.map((color, index) => (
        <span key={index} className='h-1.5 rounded-sm' style={{ background: color }} />
      ))}
    </span>
  );
  const ctx = '#2C2C29';
  const add = 'rgba(92,201,138,.55)';
  const del = 'rgba(242,139,155,.55)';
  return (
    <span className='flex h-[72px] gap-2 bg-[#121211] p-3'>
      {split ? (
        <>
          {rows([ctx, del, ctx, ctx, ctx])}
          {rows([ctx, add, add, ctx, ctx])}
        </>
      ) : (
        rows([ctx, del, add, add, ctx])
      )}
    </span>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className='text-[13px] font-medium'>{title}</p>
      {children}
    </div>
  );
}

/** The same settings as Settings, Diff and review, and Editor. Each change saves at once. */
function PreferencesStep() {
  const [theme, setTheme] = useOnboardingSetting('theme');
  const [diffStyle, setDiffStyle] = useOnboardingSetting('diffStyle');
  const [editor, setEditor] = useOnboardingSetting('editor');
  const [wrap, setWrap] = useOnboardingSetting('diffWrap');
  const themes = COPY.settings.diff.themes;
  return (
    <OnboardingStep
      title={copy.title}
      subtitle={copy.subtitle}
      backTo='/onboarding/repos'
      nextTo='/onboarding/alerts'
      canContinue
      onContinue={() => undefined}
    >
      <Section title={copy.theme}>
        <div role='radiogroup' className='mt-2.5 grid grid-cols-3 gap-3.5'>
          <Card label={themes.dark} selected={theme === 'dark'} onSelect={() => setTheme('dark')}>
            <ThemeThumb bg='#121211' side='#0C0C0B' bar='#5A5955' />
          </Card>
          <Card
            label={themes.light}
            selected={theme === 'light'}
            onSelect={() => setTheme('light')}
          >
            <ThemeThumb bg='#FFFFFF' side='#F4F3EF' bar='#C9C7C1' />
          </Card>
          <Card
            label={themes.system}
            selected={theme === 'system'}
            onSelect={() => setTheme('system')}
          >
            <span className='relative block'>
              <span
                className='flex h-[92px]'
                style={{ background: 'linear-gradient(90deg, #121211 50%, #FFFFFF 50%)' }}
              >
                <span
                  className='flex w-[30%] flex-col gap-[5px] px-[7px] py-2.5'
                  style={{ background: 'linear-gradient(90deg, #0C0C0B 50%, #F4F3EF 50%)' }}
                >
                  {[0.9, 0.45, 0.45, 0.45].map((opacity, index) => (
                    <span key={index} className='h-1 rounded-sm bg-[#8F8D88]' style={{ opacity }} />
                  ))}
                </span>
                <span className='flex flex-1 flex-col gap-[5px] p-2.5'>
                  <span className='h-[5px] w-[70%] rounded-[3px] bg-[#8F8D88]' />
                  <span className='h-[5px] w-[90%] rounded-[3px] bg-[rgba(92,201,138,.6)]' />
                  <span className='h-[5px] w-[60%] rounded-[3px] bg-[rgba(242,139,155,.6)]' />
                  <span className='h-[5px] w-[80%] rounded-[3px] bg-[#8F8D88]' />
                </span>
              </span>
            </span>
          </Card>
        </div>
      </Section>
      <Section title={copy.diffs}>
        <div role='radiogroup' className='mt-2.5 grid grid-cols-2 gap-3.5'>
          <Card
            label={COPY.settings.diff.unified}
            selected={diffStyle === 'unified'}
            onSelect={() => setDiffStyle('unified')}
          >
            <DiffThumb />
          </Card>
          <Card
            label={COPY.settings.diff.split}
            selected={diffStyle === 'split'}
            onSelect={() => setDiffStyle('split')}
          >
            <DiffThumb split />
          </Card>
        </div>
      </Section>
      <div className='flex items-center gap-4 rounded-xl bg-card px-4 py-3.5 ring-1 ring-line'>
        <div className='min-w-0 flex-1'>
          <p className='text-[13.5px] font-medium'>{copy.editor}</p>
          <p className='mt-0.5 text-xs text-foreground-subtle'>{copy.editorHint}</p>
        </div>
        <SelectField
          aria-label={copy.editor}
          value={editor}
          onValueChange={setEditor}
          options={(['code', 'cursor', 'zed'] as const).map((id) => ({
            value: id,
            label: COPY.editorOpen.names[id]
          }))}
        />
      </div>
      <div className='flex items-center gap-4 rounded-xl bg-card px-4 py-3.5 ring-1 ring-line'>
        <p className='flex-1 text-[13.5px] font-medium'>{COPY.settings.diff.wrap}</p>
        <Toggle checked={wrap} onChange={setWrap} label={COPY.settings.diff.wrap} />
      </div>
    </OnboardingStep>
  );
}
