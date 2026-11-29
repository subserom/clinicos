import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { checkedKey, maxAttachmentBytes, type AttachmentStorage } from './types';
export class S3AttachmentStorage implements AttachmentStorage {
  readonly kind = 's3' as const;
  constructor(
    private client: S3Client,
    private bucket: string,
    private encryption: 'AES256' | 'aws:kms' = 'AES256',
    private kmsKey?: string,
  ) {}
  async put(key: string, bytes: Buffer, mime: string) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: checkedKey(key),
        Body: bytes,
        ContentType: mime,
        ContentLength: bytes.length,
        IfNoneMatch: '*',
        ServerSideEncryption: this.encryption,
        ...(this.kmsKey ? { SSEKMSKeyId: this.kmsKey } : {}),
      }),
    );
  }
  async get(key: string) {
    const response = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: checkedKey(key) }),
    );
    if (!response.Body) throw Error('Storage object missing');
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
      length += chunk.length;
      if (length > maxAttachmentBytes) throw Error('Storage object too large');
      chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks);
  }
  async remove(key: string) {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: checkedKey(key) }));
  }
}
