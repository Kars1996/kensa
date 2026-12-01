import { createFileRoute } from '@tanstack/react-router';

import { Toggle } from '@/components/global/toggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';
import { playSound, SOUND_NAMES } from '@/lib/sound';

import { COPY } from '@/constants';

import { SettingsGroup, SettingsPage, SettingsRow } from './-components/settings-page';

export const Route = createFileRoute('/settings/notifications')({ component: NotificationsPage });

type Kind = 'review' | 'rereview' | 'mention' | 'comments';
const KINDS: Kind[] = ['review', 'rereview', 'mention', 'comments'];

/** The three switches of one event: a system pop-up, the red dot, and a sound. */
function MatrixRow({ kind }: { kind: Kind }) {
  const copy = COPY.settings.notifications;
  const [reviews, setReviews] = useSetting('notifyReviewRequests');
  const [reReviews, setReReviews] = useSetting('notifyReReviews');
  const [replies, setReplies] = useSetting('notifyReplies');
  const [dots, setDots] = useSetting('notifyDot');
  const [sounds, setSounds] = useSetting('notifySound');
  const desktop = kind === 'review' ? reviews : kind === 'rereview' ? reReviews : replies;
  const setDesktop =
    kind === 'review' ? setReviews : kind === 'rereview' ? setReReviews : setReplies;
  const info = copy.events[kind];
  return (
    <div
      data-setting-id={`notify-${kind}`}
      className='grid grid-cols-[minmax(0,1fr)_72px_72px_72px] items-center gap-2 px-4 py-3'
    >
      <div className='min-w-0'>
        <p className='text-[13px] font-medium'>{info.title}</p>
        <p className='text-xs text-foreground-subtle'>{info.hint}</p>
      </div>
      <span className='justify-self-center'>
        <Toggle
          checked={desktop}
          onChange={setDesktop}
          label={`${info.title}: ${copy.channels.desktop}`}
        />
      </span>
      <span className='justify-self-center'>
        <Toggle
          checked={dots[kind] ?? true}
          onChange={(value) => setDots({ ...dots, [kind]: value })}
          label={`${info.title}: ${copy.channels.dot}`}
        />
      </span>
      <span className='justify-self-center'>
        <Toggle
          checked={sounds[kind] ?? false}
          onChange={(value) => setSounds({ ...sounds, [kind]: value })}
          label={`${info.title}: ${copy.channels.sound}`}
        />
      </span>
    </div>
  );
}

function NotificationsPage() {
  const copy = COPY.settings.notifications;
  const [quiet, setQuiet] = useSetting('quietHours');
  const [hour, setHour] = useSetting('snoozeHour');
  const [from, setFrom] = useSetting('quietFrom');
  const [to, setTo] = useSetting('quietTo');
  const [soundName, setSoundName] = useSetting('notifySoundName');
  return (
    <SettingsPage title={copy.title} description={copy.description}>
      <SettingsGroup title={COPY.settings.groups.alerts}>
        <div className='grid grid-cols-[minmax(0,1fr)_72px_72px_72px] gap-2 px-4 py-2 text-[11px] font-medium tracking-[0.06em] text-foreground-subtle uppercase'>
          <span />
          <span className='text-center'>{copy.channels.desktop}</span>
          <span className='text-center'>{copy.channels.dot}</span>
          <span className='text-center'>{copy.channels.sound}</span>
        </div>
        {KINDS.map((kind) => (
          <MatrixRow key={kind} kind={kind} />
        ))}
      </SettingsGroup>
      <SettingsGroup title={COPY.settings.groups.delivery}>
        <SettingsRow settingId='sound-name' title={copy.soundName} hint={copy.soundNameHint}>
          <SelectField
            aria-label={copy.soundName}
            value={soundName}
            onValueChange={(value) => {
              setSoundName(value);
              playSound(value);
            }}
            options={SOUND_NAMES.map((name) => ({ value: name, label: copy.sounds[name] }))}
          />
          <Button variant='secondary' size='sm' onClick={() => playSound(soundName)}>
            {copy.playSound}
          </Button>
        </SettingsRow>
        <SettingsRow settingId='snooze-hour' title={copy.snoozeHour} hint={copy.snoozeHourHint}>
          <SelectField
            aria-label={copy.snoozeHour}
            value={String(hour)}
            onValueChange={(value) => setHour(Number(value))}
            options={[6, 7, 8, 9, 10, 11, 12].map((value) => ({
              value: String(value),
              label: `${String(value).padStart(2, '0')}:00`
            }))}
          />
        </SettingsRow>
        <SettingsRow settingId='quiet-hours' title={copy.quiet} hint={copy.quietHint}>
          <Toggle checked={quiet} onChange={setQuiet} label={copy.quiet} />
        </SettingsRow>
        {quiet && (
          <SettingsRow
            settingId='quiet-between'
            title={copy.quietBetween}
            hint={copy.quietBetweenHint}
          >
            <Input
              type='time'
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              className='w-28'
            />
            <span className='text-xs text-foreground-subtle'>{copy.quietTo}</span>
            <Input
              type='time'
              value={to}
              onChange={(event) => setTo(event.target.value)}
              className='w-28'
            />
          </SettingsRow>
        )}
      </SettingsGroup>
    </SettingsPage>
  );
}
