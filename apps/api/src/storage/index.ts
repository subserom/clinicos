import { resolve } from 'node:path';
import { S3Client } from '@aws-sdk/client-s3';
import { LocalAttachmentStorage } from './local';
import { S3AttachmentStorage } from './s3';
import type { AttachmentStorage } from './types';
export function attachmentStorage(
  kind = process.env.ATTACHMENT_STORAGE || 'local',
): AttachmentStorage {
  if (kind === 'local') {
    if (process.env.NODE_ENV === 'production')
      throw Error('Production attachments require S3 storage');
    return new LocalAttachmentStorage(
      process.env.ATTACHMENT_LOCAL_ROOT || resolve(__dirname, '../../../../.data/attachments'),
    );
  }
  if (kind !== 's3') throw Error('Unknown attachment storage');
  const {
    ATTACHMENT_S3_BUCKET: bucket,
    ATTACHMENT_S3_REGION: region,
    ATTACHMENT_S3_ENDPOINT: endpoint,
    ATTACHMENT_S3_KMS_KEY: kms,
  } = process.env;
  if (!bucket || !region) throw Error('S3 bucket and region required');
  if (endpoint) {
    const url = new URL(endpoint);
    if (url.username || url.password || url.search || url.hash || url.protocol !== 'https:')
      throw Error('S3 endpoint requires credential-free HTTPS');
  }
  return new S3AttachmentStorage(
    new S3Client({
      region,
      endpoint: endpoint || undefined,
      forcePathStyle: process.env.ATTACHMENT_S3_PATH_STYLE === 'true',
      maxAttempts: 3,
    }),
    bucket,
    kms ? 'aws:kms' : 'AES256',
    kms,
  );
}
