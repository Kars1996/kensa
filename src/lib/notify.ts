import type { QueryClient } from '@tanstack/react-query';
import {
  isPermissionGranted,
  requestPermission,
  sendNotification
} from '@tauri-apps/plugin-notification';

import { commands } from '@/lib/ipc';
import type { MergeRequestRow } from '@/lib/ipc';
import { mrKeyOf } from '@/lib/keys';
import { notificationExtra } from '@/lib/notification-target';
import { settingsQuery } from '@/lib/queries';
import { DEFAULT_VOICES, playSound, SOUND_DEFAULT_ON, type SoundEvent } from '@/lib/sound';

import { COPY } from '@/constants';
import { SETTING_DEFAULTS, type SettingKey } from '@/constants/settings';

export function read<K extends SettingKey>(
  queryClient: QueryClient,
  key: K
): (typeof SETTING_DEFAULTS)[K] {
  const raw = queryClient.getQueryData(settingsQuery.queryKey)?.[key];
  return (
    raw === undefined ? SETTING_DEFAULTS[key] : JSON.parse(raw)
  ) as (typeof SETTING_DEFAULTS)[K];
}

export function write<K extends SettingKey>(
  queryClient: QueryClient,
  key: K,
  value: (typeof SETTING_DEFAULTS)[K]
) {
  queryClient.setQueryData(settingsQuery.queryKey, (old) => ({
    ...old,
    [key]: JSON.stringify(value)
  }));
  void commands.setSetting(key, JSON.stringify(value));
}

/** The requests that got a notification and have not been looked at yet. */
export function unreadKeys(queryClient: QueryClient) {
  return read(queryClient, 'unread');
}

export function markRead(queryClient: QueryClient, keys: string[]) {
  const current = read(queryClient, 'unread');
  const next = current.filter((key) => !keys.includes(key));
  if (next.length !== current.length) write(queryClient, 'unread', next);
}

/** Forget unread marks for requests that left the inbox, so a dot cannot outlive its request. */
export function pruneUnread(queryClient: QueryClient, rows: MergeRequestRow[]) {
  const live = new Set(rows.map(mrKeyOf));
  const current = read(queryClient, 'unread');
  const next = current.filter((key) => live.has(key));
  if (next.length !== current.length) write(queryClient, 'unread', next);
}

/**
 * Drop saved state for requests that are gone: viewed marks, and snoozes that have ended. These
 * live in settings, and every write rewrites the whole value, so they stay small.
 */
export function pruneLocalState(queryClient: QueryClient, rows: MergeRequestRow[]) {
  const live = new Set(rows.map(mrKeyOf));
  const viewed = read(queryClient, 'viewedFiles');
  const keptViewed = Object.fromEntries(Object.entries(viewed).filter(([key]) => live.has(key)));
  if (Object.keys(keptViewed).length !== Object.keys(viewed).length) {
    write(queryClient, 'viewedFiles', keptViewed);
  }
  const now = Date.now();
  const snoozed = read(queryClient, 'snoozed');
  const keptSnoozed = Object.fromEntries(
    Object.entries(snoozed).filter(([key, until]) => live.has(key) && until > now)
  );
  if (Object.keys(keptSnoozed).length !== Object.keys(snoozed).length) {
    write(queryClient, 'snoozed', keptSnoozed);
  }
}

/** Put the unread dot back on requests, so they stand out again. */
export function markUnread(queryClient: QueryClient, keys: string[]) {
  const current = read(queryClient, 'unread');
  const next = [...current, ...keys.filter((key) => !current.includes(key))];
  if (next.length !== current.length) write(queryClient, 'unread', next);
}

export function markAllRead(queryClient: QueryClient) {
  if (read(queryClient, 'unread').length > 0) write(queryClient, 'unread', []);
}

type Event = { kind: 'review' | 'rereview' | 'mention' | 'comments'; row: MergeRequestRow };

/** What is new between two syncs: review requests and mentions that were not there before. */
export function diffInbox(before: MergeRequestRow[], after: MergeRequestRow[]): Event[] {
  const known = new Map(before.map((row) => [mrKeyOf(row), row]));
  const events: Event[] = [];
  for (const row of after) {
    const old = known.get(mrKeyOf(row));
    if (row.reason === 'review' && old?.reason !== 'review') events.push({ kind: 'review', row });
    else if (row.mentioned && !old?.mentioned) events.push({ kind: 'mention', row });
    // New commits landed on a request the user reviews. The head commit comes with the list.
    else if (old && row.reviewing && row.headSha && old.headSha && row.headSha !== old.headSha) {
      events.push({ kind: 'rereview', row });
    }
    // Someone commented on a request you wrote or are reviewing. The count comes with the
    // list, so this costs no request.
    // A negative count means the host has not counted yet, so the first count is not news.
    else if (
      old &&
      old.comments >= 0 &&
      row.comments > old.comments &&
      (row.reason === 'mine' || row.reviewing)
    ) {
      events.push({ kind: 'comments', row });
    }
  }
  return events;
}

const TITLES: Record<Event['kind'], string> = {
  review: 'Review requested',
  rereview: 'New commits to review',
  mention: 'You were mentioned',
  comments: 'New comments'
};

/** Tell the user about new events, if their settings allow it, and remember them as unread. */
/** A comment event is dropped when the newest comment is the user's own. One request per event. */
async function withoutOwnComments(queryClient: QueryClient, events: Event[], force: boolean) {
  if (force) return events;
  const instances = queryClient.getQueryData<Array<{ id: number; username: string }>>([
    'instances'
  ]);
  const kept: Event[] = [];
  for (const event of events) {
    if (event.kind !== 'comments') {
      kept.push(event);
      continue;
    }
    const me = instances?.find((instance) => instance.id === event.row.instanceId)?.username;
    const author = await commands
      .getLatestCommenter(event.row.instanceId, event.row.projectId, event.row.iid)
      .catch(() => null);
    if (!me || author !== me) kept.push(event);
  }
  return kept;
}

/** Whether the clock is inside the quiet hours the user set. They may run past midnight. */
function inQuietHours(queryClient: QueryClient, now = new Date()) {
  if (!read(queryClient, 'quietHours')) return false;
  const minutes = (text: string) => {
    const [hour = '0', minute = '0'] = text.split(':');
    return Number(hour) * 60 + Number(minute);
  };
  const from = minutes(read(queryClient, 'quietFrom'));
  const to = minutes(read(queryClient, 'quietTo'));
  const current = now.getHours() * 60 + now.getMinutes();
  return from <= to ? current >= from && current < to : current >= from || current < to;
}

export async function announce(queryClient: QueryClient, rawEvents: Event[], force = false) {
  const events = await withoutOwnComments(queryClient, rawEvents, force);
  const desktopKeys = {
    review: 'notifyReviewRequests',
    rereview: 'notifyReReviews',
    mention: 'notifyReplies',
    comments: 'notifyReplies'
  } as const;
  const dots = read(queryClient, 'notifyDot');
  const sounds = read(queryClient, 'notifySound');
  const wantsDesktop = (event: Event) => force || read(queryClient, desktopKeys[event.kind]);
  const wantsDot = (event: Event) => force || (dots[event.kind] ?? true);
  const wantsSound = (event: Event) =>
    force || (sounds[event.kind] ?? SOUND_DEFAULT_ON[event.kind]);
  const relevant = events.filter(
    (event) => wantsDesktop(event) || wantsDot(event) || wantsSound(event)
  );
  if (relevant.length === 0) return;

  // The red dot shows whether or not the system lets us pop a notification up.
  const dotted = relevant.filter(wantsDot);
  if (dotted.length > 0) {
    const unread = new Set(read(queryClient, 'unread'));
    for (const event of dotted) unread.add(mrKeyOf(event.row));
    write(queryClient, 'unread', [...unread]);
  }

  const quiet =
    !force && (read(queryClient, 'pausedUntil') > Date.now() || inQuietHours(queryClient));
  const sounding = relevant.find(wantsSound);
  if (!quiet && sounding) voiceFor(queryClient, sounding.kind, force);
  const wanted = relevant.filter(wantsDesktop);
  if (wanted.length === 0) return;

  // Paused from the tray or in quiet hours: the dot still shows, the pop-up and the sound wait.
  if (quiet) return;

  // A system notification cannot blur. With privacy on, it says only that something is waiting.
  const covered = read(queryClient, 'privacyMode') !== 'off';
  try {
    let granted = await isPermissionGranted();
    if (!granted) granted = (await requestPermission()) === 'granted';
    if (!granted) return;
    // Many at once become one notification, so a first sync does not flood the screen.
    if (covered) {
      sendNotification({
        title: COPY.privacy.notification.title,
        body:
          wanted.length > 1
            ? COPY.privacy.notificationMany(wanted.length)
            : COPY.privacy.notification.body
      });
      return;
    }
    if (wanted.length > 3) {
      sendNotification({
        title: 'Kensa',
        body: `${wanted.length} merge requests need your attention`
      });
      return;
    }
    for (const event of wanted) {
      sendNotification({
        title: TITLES[event.kind],
        body: `${event.row.title}\n${event.row.projectPath} !${event.row.iid}`,
        extra: notificationExtra(event.row)
      });
    }
  } catch {
    /* outside the desktop app there is nothing to show */
  }
}

const fake = (n: number, reason: string): MergeRequestRow => ({
  instanceId: 0,
  projectId: 900,
  iid: n,
  title: `Test request ${n}`,
  projectPath: 'kensa/dev-test',
  author: { id: 0, name: 'Test User', username: 'test', avatarUrl: null },
  sourceBranch: 'feature',
  targetBranch: 'main',
  draft: false,
  hasConflicts: false,
  comments: 0,
  webUrl: '',
  updatedAt: new Date().toISOString(),
  reason
});

/** For the dev toolbar: send a test notification of one kind, as if a sync had found it. */
export async function sendTest(
  queryClient: QueryClient,
  kind: 'review' | 'mention' | 'comments' | 'batch'
) {
  const events: Event[] =
    kind === 'batch'
      ? [1, 2, 3, 4, 5].map((n) => ({ kind: 'review', row: fake(n, 'review') }))
      : [{ kind, row: fake(1, kind === 'review' ? 'review' : 'mine') }];
  await announce(queryClient, events, true);
}

/** Whether pop-ups and sounds wait now: the user paused them from the tray, or it is quiet hours. */
export const notificationsQuiet = (queryClient: QueryClient) =>
  read(queryClient, 'pausedUntil') > Date.now() || inQuietHours(queryClient);

/** Play the voice chosen for an event at the saved volume. Muted while focused, unless `force`. */
function voiceFor(queryClient: QueryClient, event: SoundEvent, force = false) {
  if (!force && read(queryClient, 'soundMuteFocused') && document.hasFocus()) return;
  const voice = read(queryClient, 'soundVoices')[event] ?? DEFAULT_VOICES[event];
  playSound(voice as Parameters<typeof playSound>[0], read(queryClient, 'soundVolume'));
}

/**
 * The sound of an event the user caused or waits for: a push, a snooze, a pipeline result. It
 * waits while paused, in quiet hours, or when the event's own switch is off.
 */
export function chime(queryClient: QueryClient, event: SoundEvent, ignoreSwitch = false) {
  if (notificationsQuiet(queryClient)) return;
  const on = read(queryClient, 'notifySound')[event] ?? SOUND_DEFAULT_ON[event];
  if (!ignoreSwitch && !on) return;
  voiceFor(queryClient, event);
}

/** A plain desktop notification, for work the user started and walked away from. It waits while paused or in quiet hours. */
export async function notifyPlain(queryClient: QueryClient, title: string, body: string) {
  if (read(queryClient, 'pausedUntil') > Date.now() || inQuietHours(queryClient)) return;
  try {
    let granted = await isPermissionGranted();
    if (!granted) granted = (await requestPermission()) === 'granted';
    if (granted) sendNotification({ title, body });
  } catch {
    /* outside the desktop app there is nothing to show */
  }
}

/** For the dev toolbar: put the app in a state with this many unread requests. */
export function setUnreadCount(queryClient: QueryClient, amount: number) {
  write(
    queryClient,
    'unread',
    Array.from({ length: amount }, (_, index) => mrKeyOf(fake(index + 1, 'review')))
  );
}
