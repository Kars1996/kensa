import { createFileRoute } from '@tanstack/react-router';

import { Toggle } from '@/components/global/toggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { SelectField } from '@/components/ui/select';
import { useSetting } from '@/hooks/use-setting';
import {
  DEFAULT_VOICES,
  MATRIX_EVENTS,
  playSound,
  SOUND_DEFAULT_ON,
  SOUND_EVENTS,
  SOUND_VOICES,
  type SoundEvent,
  type SoundVoice
} from '@/lib/sound';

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

/** The volume, the focus rule, and one row per event: its switch, its voice and a preview. */
function SoundsGroup() {
  const copy = COPY.settings.notifications;
  const sound = copy.sound;
  const [volume, setVolume] = useSetting('soundVolume');
  const [muteFocused, setMuteFocused] = useSetting('soundMuteFocused');
  const [voices, setVoices] = useSetting('soundVoices');
  const [switches, setSwitches] = useSetting('notifySound');
  const voiceOf = (event: SoundEvent) => (voices[event] ?? DEFAULT_VOICES[event]) as SoundVoice;
  return (
    <SettingsGroup title={sound.title} description={sound.description}>
      <SettingsRow settingId='sound-volume' title={sound.volume} hint={sound.volumeHint}>
        <input
          type='range'
          min={0}
          max={100}
          step={5}
          value={volume}
          aria-label={sound.volume}
          onChange={(event) => setVolume(Number(event.target.value))}
          // A sound at the new level confirms the slider, once the user lets go.
          onPointerUp={() => playSound(voiceOf('review'), volume)}
          onKeyUp={() => playSound(voiceOf('review'), volume)}
          className='w-40 accent-foreground'
        />
        <span className='w-10 text-right text-xs text-foreground-subtle tabular-nums'>
          {volume}%
        </span>
      </SettingsRow>
      <SettingsRow
        settingId='sound-mute-focused'
        title={sound.muteFocused}
        hint={sound.muteFocusedHint}
      >
        <Toggle checked={muteFocused} onChange={setMuteFocused} label={sound.muteFocused} />
      </SettingsRow>
      {SOUND_EVENTS.map((event) => {
        const inMatrix = (MATRIX_EVENTS as readonly string[]).includes(event);
        const hasSwitch = !inMatrix && event !== 'push';
        const hint =
          event === 'push'
            ? sound.pushHint
            : (sound.eventHints as Record<string, string | undefined>)[event];
        return (
          <SettingsRow
            key={event}
            settingId={`sound-${event}`}
            title={sound.events[event]}
            hint={hint}
          >
            {hasSwitch && (
              <Toggle
                checked={switches[event] ?? SOUND_DEFAULT_ON[event]}
                onChange={(value) => setSwitches({ ...switches, [event]: value })}
                label={`${sound.events[event]}: ${copy.channels.sound}`}
              />
            )}
            <SelectField
              aria-label={sound.voiceFor(sound.events[event])}
              value={voiceOf(event)}
              onValueChange={(value) => {
                setVoices({ ...voices, [event]: value });
                playSound(value, volume);
              }}
              options={SOUND_VOICES.map((value) => ({ value, label: sound.voices[value] }))}
            />
            <Button variant='secondary' size='sm' onClick={() => playSound(voiceOf(event), volume)}>
              {copy.playSound}
            </Button>
          </SettingsRow>
        );
      })}
    </SettingsGroup>
  );
}

function NotificationsPage() {
  const copy = COPY.settings.notifications;
  const [quiet, setQuiet] = useSetting('quietHours');
  const [hour, setHour] = useSetting('snoozeHour');
  const [from, setFrom] = useSetting('quietFrom');
  const [to, setTo] = useSetting('quietTo');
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
      <SoundsGroup />
      <SettingsGroup title={COPY.settings.groups.delivery}>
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
