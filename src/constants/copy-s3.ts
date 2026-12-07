/** Words for uploads to a bucket of your own (Amazon S3, Cloudflare R2, Backblaze B2, MinIO). */
export const S3_COPY = {
  settings: {
    title: 'Uploads to your bucket',
    nav: 'Uploads',
    description:
      'Send pasted and dropped images and files to a bucket you own, and not to the host. Works with Amazon S3, Cloudflare R2, Backblaze B2 and MinIO.',
    onShort: 'Your bucket is on',
    offShort: 'Host uploads',
    useAll: 'Use for all pasted and dropped images and files',
    useAllHint:
      'Comments and descriptions on GitLab, GitHub and Azure DevOps put the file in your bucket and link to it. Readers need to be able to open that address.',
    useAllNeedsSetup: 'Fill in the bucket and save the secret access key first.',
    bucketGroup: 'Bucket',
    endpoint: 'Endpoint',
    endpointHint:
      'The service address, such as https://<account>.r2.cloudflarestorage.com. Leave it empty for Amazon S3.',
    bucket: 'Bucket name',
    bucketHint: 'The bucket must already exist.',
    region: 'Region',
    regionHint: 'For example us-east-1. Cloudflare R2 uses auto.',
    prefix: 'Path prefix',
    prefixHint: 'A folder in the bucket, such as kensa/. Empty puts files at the top.',
    publicUrl: 'Public URL prefix',
    publicUrlHint:
      'The address readers open files at, such as https://cdn.example.com. Empty uses the bucket address.',
    pathStyle: 'Path-style addressing',
    pathStyleHint:
      'Put the bucket in the path (host/bucket/key) and not in the host name (bucket.host/key). MinIO needs this.',
    keysGroup: 'Access keys',
    accessKeyId: 'Access key ID',
    accessKeyIdHint: 'Not a secret. It is saved in Kensa settings.',
    secret: 'Secret access key',
    secretHintSaved: 'Saved in the keychain. It never shows again. Paste a new one to replace it.',
    secretHintNone: 'Kept in the OS keychain only. It is never saved in settings or logged.',
    saveSecret: 'Save',
    removeSecret: 'Remove',
    secretPlaceholder: 'Secret access key',
    secretSavedPlaceholder: 'Saved',
    test: 'Test the bucket',
    testHint: 'Uploads a tiny text file and shows the address, or the exact answer of the bucket.',
    testButton: 'Test',
    testing: 'Testing…',
    testOk: (url: string) => `Uploaded. The file is at ${url}`,
    keywords: ['s3', 'r2', 'cloudflare', 'backblaze', 'b2', 'minio', 'bucket', 'aws']
  }
} as const;
