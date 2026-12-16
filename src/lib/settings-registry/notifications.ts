import {
  DEFAULT_VOICES,
  MATRIX_EVENTS,
  SOUND_DEFAULT_ON,
  SOUND_EVENTS,
  SOUND_VOICES
} from '@/lib/sound';

import { COPY } from '@/constants';

import { toggle, toggleIn, choice, text, action } from './helpers';
import type { SettingEntry } from './types';

const notifications = COPY.settings.notifications;
const KINDS = ['review', 'rereview', 'mention', 'comments'] as const;

const DESKTOP_KEY = {
  review: 'notifyReviewRequests',
  rereview: 'notifyReReviews',
  mention: 'notifyReplies',
  comments: 'notifyReplies'
} as const;

const CHANNELS = [
  { id: 'desktop', words: ['popup', 'system', 'banner'] },
  { id: 'dot', words: ['red dot', 'badge', 'unread'] },
  { id: 'sound', words: ['audio', 'chime', 'ping'] }
] as const;

const notificationEntries: SettingEntry[] = KINDS.flatMap((kind) =>
  CHANNELS.map((channel): SettingEntry => {
    const info = notifications.events[kind];
    const title = `${info.title}: ${notifications.channels[channel.id]}`;
    const rest = {
      id: `notify-${kind}-${channel.id}`,
      anchor: `notify-${kind}`,
      title,
      hint: info.hint,
      keywords: ['notification', 'alert', ...channel.words],
      page: 'notifications' as const
    };
    return channel.id === 'desktop'
      ? toggle(DESKTOP_KEY[kind], rest)
      : toggleIn(
          channel.id === 'dot' ? 'notifyDot' : 'notifySound',
          kind,
          channel.id === 'dot',
          rest
        );
  })
);

// A voice picker for every event, plus a sound switch for the events with no pop-up or dot.

const soundEntries: SettingEntry[] = SOUND_EVENTS.flatMap((event): SettingEntry[] => {
  const sound = notifications.sound;
  const title = sound.events[event];
  const hint = (sound.eventHints as Record<string, string | undefined>)[event];
  const entries: SettingEntry[] = [
    {
      id: `sound-voice-${event}`,
      anchor: `sound-${event}`,
      title: sound.voiceFor(title),
      hint,
      keywords: ['sound', 'voice', 'chime', 'audio', title.toLowerCase()],
      page: 'notifications',
      control: {
        kind: 'choice',
        key: 'soundVoices',
        sub: event,
        subDefault: DEFAULT_VOICES[event],
        options: SOUND_VOICES.map((value) => ({ value, label: sound.voices[value] }))
      }
    }
  ];
  if (!(MATRIX_EVENTS as readonly string[]).includes(event) && event !== 'push') {
    entries.push(
      toggleIn('notifySound', event, SOUND_DEFAULT_ON[event], {
        id: `notify-${event}-sound`,
        anchor: `sound-${event}`,
        title: `${title}: ${notifications.channels.sound}`,
        hint,
        keywords: ['notification', 'sound', 'audio', 'chime'],
        page: 'notifications'
      })
    );
  }
  return entries;
});

export const NOTIFICATION_ENTRIES: SettingEntry[] = [
  // Notifications
  ...notificationEntries,
  ...soundEntries,
  action(
    {
      id: 'sound-volume',
      title: notifications.sound.volume,
      hint: notifications.sound.volumeHint,
      keywords: ['sound', 'volume', 'loud', 'quiet', 'audio', 'mute'],
      page: 'notifications'
    },
    'soundVolume'
  ),
  toggle('soundMuteFocused', {
    id: 'sound-mute-focused',
    title: notifications.sound.muteFocused,
    hint: notifications.sound.muteFocusedHint,
    keywords: ['sound', 'mute', 'focus', 'silent', 'audio', 'window'],
    page: 'notifications'
  }),
  choice(
    'snoozeHour',
    [6, 7, 8, 9, 10, 11, 12].map((value) => ({
      value,
      label: `${String(value).padStart(2, '0')}:00`
    })),
    {
      id: 'snooze-hour',
      title: notifications.snoozeHour,
      hint: notifications.snoozeHourHint,
      keywords: ['snooze', 'morning', 'later', 'remind', 'time'],
      page: 'notifications'
    }
  ),
  toggle('quietHours', {
    id: 'quiet-hours',
    title: notifications.quiet,
    hint: notifications.quietHint,
    keywords: ['do not disturb', 'dnd', 'night', 'silence', 'mute', 'schedule'],
    page: 'notifications'
  }),
  text('quietFrom', {
    id: 'quiet-between',
    title: notifications.quietBetween,
    hint: notifications.quietBetweenHint,
    keywords: ['quiet hours', 'night', 'time', 'from', 'until', 'schedule'],
    page: 'notifications'
  })
];
