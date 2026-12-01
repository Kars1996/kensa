import { createFileRoute } from '@tanstack/react-router';

import { Avatar } from '@/components/global/avatar';
import { Checkbox } from '@/components/global/checkbox';
import { Private } from '@/components/global/private';
import { Segmented } from '@/components/global/segmented';
import { Toggle } from '@/components/global/toggle';
import { useSetting } from '@/hooks/use-setting';
import { useShortcuts } from '@/lib/shortcuts';

import { COPY } from '@/constants';
import { PRIVATE_KINDS } from '@/constants/settings';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/privacy')({ component: PrivacyPage });

const copy = COPY.privacy;

/** A made-up merge request row. It is drawn with the same wrappers as the real lists. */
function PreviewCard() {
  const kinds = copy.kinds;
  return (
    <div className='rounded-[14px] bg-white/[0.035] p-4 ring-1 ring-white/8'>
      <div className='flex items-start gap-3'>
        <Avatar name={kinds.name.sample} size={32} />
        <div className='min-w-0 flex-1'>
          <p className='flex items-center gap-2 text-xs text-foreground-muted'>
            <Private kind='path'>
              <span className='font-mono'>{kinds.path.sample}</span>
            </Private>
            <span className='text-foreground-subtle'>!412</span>
          </p>
          <p className='mt-0.5 text-[14px] font-semibold'>
            <Private kind='title'>{kinds.title.sample}</Private>
          </p>
          <p className='mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-foreground-subtle'>
            <Private kind='name'>{kinds.name.sample}</Private>
            <Private kind='email'>{kinds.email.sample}</Private>
            <Private kind='branch'>
              <span className='font-mono'>{kinds.branch.sample}</span>
            </Private>
          </p>
          <p className='mt-2 text-[13px] text-foreground-muted'>
            <Private kind='body' block>
              {kinds.body.sample}
            </Private>
          </p>
          <p className='mt-2 font-mono text-xs text-foreground-subtle'>
            <Private kind='secret'>{kinds.secret.sample}</Private>
          </p>
        </div>
      </div>
    </div>
  );
}

function PrivacyPage() {
  const [mode, setMode] = useSetting('privacyMode');
  const [scope, setScope] = useSetting('privacyScope');
  const [blurOnBlur, setBlurOnBlur] = useSetting('privacyBlurOnBlur');
  const { label } = useShortcuts();
  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsGroup>
        <SettingsRow title={copy.mode} hint={copy.modeHint}>
          <Segmented
            value={mode}
            onChange={setMode}
            options={(['off', 'blur', 'hide'] as const).map((value) => ({
              value,
              label: copy.modes[value]
            }))}
          />
        </SettingsRow>
        <SettingsRow title={copy.blurOnBlur} hint={copy.blurOnBlurHint}>
          <Toggle checked={blurOnBlur} onChange={setBlurOnBlur} label={copy.blurOnBlur} />
        </SettingsRow>
        <SettingsRow title={copy.hotkey} hint={copy.hotkeyHint}>
          <kbd className='rounded bg-[#2a2a28] px-2 py-0.5 text-xs text-foreground-muted'>
            {label('privacyToggle')}
          </kbd>
        </SettingsRow>
      </SettingsGroup>
      <section>
        <h2 className='text-[13px] font-medium'>{copy.scope}</h2>
        <p className='mt-0.5 mb-2 text-xs text-foreground-subtle'>{copy.scopeHint}</p>
        <SettingsGroup>
          {PRIVATE_KINDS.map((kind) => (
            <div key={kind} className='px-4 py-3'>
              <Checkbox
                checked={scope[kind] ?? true}
                onChange={(checked) => setScope({ ...scope, [kind]: checked })}
                label={copy.kinds[kind].title}
              />
            </div>
          ))}
        </SettingsGroup>
      </section>
      <section>
        <h2 className='text-[13px] font-medium'>{copy.preview}</h2>
        <p className='mt-0.5 mb-2 text-xs text-foreground-subtle'>{copy.previewHint}</p>
        <PreviewCard />
      </section>
    </SettingsPage>
  );
}
