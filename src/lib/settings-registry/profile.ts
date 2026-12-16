import { COPY } from '@/constants';

import { text, action } from './helpers';
import type { SettingEntry } from './types';

const profile = COPY.settings.profile;

export const PROFILE_ENTRIES: SettingEntry[] = [
  // Profile
  text('profileName', {
    id: 'profile-name',
    title: profile.you,
    hint: profile.youHint,
    keywords: ['name', 'display name', 'username', 'me'],
    page: 'profile'
  }),
  action(
    {
      id: 'profile-picture',
      title: profile.picture,
      hint: profile.pictureHint,
      keywords: ['avatar', 'photo', 'image', 'icon'],
      page: 'profile'
    },
    'profileAvatar'
  ),
  action({
    id: 'device-data',
    title: profile.device,
    hint: profile.openData,
    keywords: ['data folder', 'app data', 'files', 'database'],
    page: 'profile'
  }),
  action({
    id: 'sign-out',
    title: profile.signOut,
    hint: profile.signOutHint,
    keywords: ['logout', 'log out', 'disconnect', 'remove accounts'],
    page: 'profile'
  })
];
