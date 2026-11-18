import { createFileRoute } from '@tanstack/react-router';

import { Toggle } from '@/components/global/toggle';
import { useSetting } from '@/hooks/use-setting';
import { cn } from '@/lib/utils';

import { COPY } from '@/constants';

import { OnboardingStep } from './-components/onboarding-step';

export const Route = createFileRoute('/onboarding/preferences')({ component: PreferencesStep });

const copy = COPY.onboarding.preferences;

function Seg<T extends string>({
  value,
  options,
  onChange
}: {
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div className='inline-flex gap-0.5 rounded-[10px] bg-well p-[3px] ring-1 ring-white/7'>
      {options.map((option) => (
        <button
          key={option.value}
          type='button'
          onClick={() => onChange(option.value)}
          className={cn(
            'h-[28px] rounded-[7px] px-3.5 text-[13px] font-medium text-foreground-muted transition-colors hover:text-foreground',
            value === option.value &&
              'bg-secondary text-foreground shadow-[inset_0_0_0_1px_rgba(255,255,255,0.06)]'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Row({
  title,
  hint,
  children
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className='flex items-center gap-4 border-b border-white/6 px-4 py-3.5 last:border-b-0'>
      <div className='min-w-0 flex-1'>
        <p className='text-[13.5px] font-medium'>{title}</p>
        {hint && <p className='mt-0.5 text-xs text-foreground-subtle'>{hint}</p>}
      </div>
      {children}
    </div>
  );
}

/** The same settings as Settings, Diff and review, and Editor. Each change saves at once. */
function PreferencesStep() {
  const [theme, setTheme] = useSetting('theme');
  const [diffStyle, setDiffStyle] = useSetting('diffStyle');
  const [editor, setEditor] = useSetting('editor');
  const [wrap, setWrap] = useSetting('diffWrap');
  return (
    <OnboardingStep
      eyebrow={copy.eyebrow}
      title={copy.title}
      subtitle={copy.subtitle}
      backTo='/onboarding/repos'
      nextTo='/onboarding/flags'
      canContinue
      onContinue={() => undefined}
    >
      <div className='rounded-xl bg-card ring-1 ring-white/8'>
        <Row title={copy.theme}>
          <Seg
            value={theme}
            onChange={setTheme}
            options={[
              { value: 'system', label: COPY.settings.diff.themes.system },
              { value: 'dark', label: COPY.settings.diff.themes.dark },
              { value: 'light', label: COPY.settings.diff.themes.light }
            ]}
          />
        </Row>
        <Row title={copy.diffs}>
          <Seg
            value={diffStyle}
            onChange={setDiffStyle}
            options={[
              { value: 'unified', label: COPY.settings.diff.unified },
              { value: 'split', label: COPY.settings.diff.split }
            ]}
          />
        </Row>
        <Row title={copy.editor} hint={copy.editorHint}>
          <select
            value={editor}
            onChange={(event) => setEditor(event.target.value as typeof editor)}
            className='h-8 rounded-lg bg-inset px-2.5 text-[13px] ring-1 ring-white/8 outline-none'
          >
            {(['code', 'cursor', 'zed'] as const).map((id) => (
              <option key={id} value={id}>
                {COPY.editorOpen.names[id]}
              </option>
            ))}
          </select>
        </Row>
        <Row title={COPY.settings.diff.wrap}>
          <Toggle checked={wrap} onChange={setWrap} label={COPY.settings.diff.wrap} />
        </Row>
      </div>
    </OnboardingStep>
  );
}
