import { S3_COPY } from '@/constants';

import { toggle, action } from './helpers';
import type { SettingEntry } from './types';

/** The rows of the uploads page: a bucket of your own. */
function uploadEntries(): SettingEntry[] {
  const copy = S3_COPY.settings;
  const page = 'uploads' as const;
  const words = [...copy.keywords, 'upload', 'storage', 'paste', 'drop', 'image', 'file'];
  const row = (id: string, title: string, hint: string, extra: string[]) =>
    action({ id: `uploads-s3-${id}`, title, hint, keywords: [...words, ...extra], page });
  return [
    toggle('uploadsS3', {
      id: 'uploads-s3',
      title: copy.useAll,
      hint: copy.useAllHint,
      keywords: [...words, 'host', 'attachments', 'own bucket'],
      page
    }),
    row('endpoint', copy.endpoint, copy.endpointHint, ['url', 'address', 'service']),
    row('bucket', copy.bucket, copy.bucketHint, ['name']),
    row('region', copy.region, copy.regionHint, ['us-east-1', 'auto']),
    row('prefix', copy.prefix, copy.prefixHint, ['folder', 'path']),
    row('public-url', copy.publicUrl, copy.publicUrlHint, ['cdn', 'domain', 'link']),
    row('path-style', copy.pathStyle, copy.pathStyleHint, ['virtual hosted', 'addressing']),
    row('access-key', copy.accessKeyId, copy.accessKeyIdHint, ['key id', 'credentials', 'akia']),
    row('secret', copy.secret, copy.secretHintNone, [
      'secret key',
      'password',
      'keychain',
      'credentials'
    ]),
    row('test', copy.test, copy.testHint, ['check', 'verify', 'connection'])
  ];
}

export const UPLOAD_ENTRIES: SettingEntry[] = [
  // Uploads to your own bucket
  ...uploadEntries()
];
