import { maxAttachmentBytes, validAttachmentBase64 } from '../packages/contracts/src/attachments';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdtemp, readFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { S3Client } from '@aws-sdk/client-s3';
import { LocalAttachmentStorage } from '../apps/api/src/storage/local';
import { S3AttachmentStorage } from '../apps/api/src/storage/s3';
import { attachmentStorage } from '../apps/api/src/storage';
import { attachmentBytes } from '../apps/api/src/clinic-attachments';
const key = () => Array.from({ length: 4 }, () => randomUUID()).join('/'),
  bytes = Buffer.from('%PDF-1.4\nSynthetic only');
afterEach(() => vi.unstubAllEnvs());
describe('private local storage and safe file validation', () => {
  it('accepts the exact 5 MiB limit and rejects one decoded byte over it', () => {
    const b = Buffer.alloc(maxAttachmentBytes);
    b.write('%PDF-1.4');
    expect(
      attachmentBytes({
        filename: 'boundary.pdf',
        mime: 'application/pdf',
        contentBase64: b.toString('base64'),
      }),
    ).toHaveLength(maxAttachmentBytes);
    const extra = Buffer.concat([b, Buffer.from('x')]);
    expect(() =>
      attachmentBytes({
        filename: 'boundary.pdf',
        mime: 'application/pdf',
        contentBase64: extra.toString('base64'),
      }),
    ).toThrow('Attachment too large');
  });

  it('roundtrips bytes in a private directory, rejects overwrite and traversal and removes only the owned object', async () => {
    const root = await mkdtemp(join(tmpdir(), 'clinicos-local-')),
      storage = new LocalAttachmentStorage(root),
      id = key();
    try {
      await storage.put(id, bytes, 'application/pdf');
      expect(await storage.get(id)).toEqual(bytes);
      await expect(storage.put(id, bytes, 'application/pdf')).rejects.toThrow();
      await expect(storage.get('../file')).rejects.toThrow();
      expect(await readFile(join(root, id))).toEqual(bytes);
      await storage.remove(id);
      await expect(storage.get(id)).rejects.toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it('rejects public roots and symlinked directories', async () => {
    expect(() => new LocalAttachmentStorage('/tmp/public/uploads')).toThrow();
    const root = await mkdtemp(join(tmpdir(), 'clinicos-link-'));
    try {
      const id = key(),
        org = id.split('/')[0];
      await symlink(tmpdir(), join(root, org));
      await expect(new LocalAttachmentStorage(root).get(id)).rejects.toThrow('Unsafe');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  it.each([
    '../synthetic.pdf',
    'a/b.pdf',
    'a\\b.pdf',
    'a\u202E.pdf',
    '.hidden.pdf',
    'a..pdf',
    'a.exe',
    'a\n.pdf',
  ])('rejects filename %j', (filename) => {
    expect(() =>
      attachmentBytes({
        filename,
        mime: 'application/pdf',
        contentBase64: bytes.toString('base64'),
      }),
    ).toThrow();
  });
  it('checks decoded size, declared signature and allows an Arabic filename', () => {
    expect(
      attachmentBytes({
        filename: 'نتيجة صناعية.pdf',
        mime: 'application/pdf',
        contentBase64: bytes.toString('base64'),
      }),
    ).toEqual(bytes);
    expect(() =>
      attachmentBytes({
        filename: 'a.pdf',
        mime: 'application/pdf',
        contentBase64: Buffer.alloc(maxAttachmentBytes+1).toString('base64'),
      }),
    ).toThrow();
    expect(() =>
      attachmentBytes({
        filename: 'a.png',
        mime: 'image/png',
        contentBase64: bytes.toString('base64'),
      }),
    ).toThrow();
  });
  it('fails closed for production local storage and unsafe S3 configuration', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(() => attachmentStorage('local')).toThrow();
    vi.stubEnv('ATTACHMENT_S3_BUCKET', 'synthetic');
    vi.stubEnv('ATTACHMENT_S3_REGION', 'us-east-1');
    vi.stubEnv('ATTACHMENT_S3_ENDPOINT', 'http://localhost');
    expect(() => attachmentStorage('s3')).toThrow();
    vi.stubEnv('ATTACHMENT_S3_ENDPOINT', 'https://user:secret@example.invalid');
    expect(() => attachmentStorage('s3')).toThrow();
  });
  it('uses the SDK default endpoint when the optional .env endpoint is blank', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('ATTACHMENT_S3_BUCKET', 'synthetic');
    vi.stubEnv('ATTACHMENT_S3_REGION', 'us-east-1');
    vi.stubEnv('ATTACHMENT_S3_ENDPOINT', '');
    const storage = attachmentStorage('s3') as S3AttachmentStorage;
    // A blank endpoint otherwise becomes an SDK provider that throws Invalid URL
    // before sending any signed request. No credentials/network are used here.
    const client = (storage as any).client as S3Client;
    try {
      expect(client.config.endpoint).toBeUndefined();
    } finally {
      client.destroy();
    }
  });
});
it('uses authenticated private S3 protocol put/get/delete with encryption and byte limits against a local protocol stub', async () => {
  const objects = new Map<string, Buffer>(),
    operations: string[] = [],
    server = createServer(async (req, res) => {
      expect(req.headers.authorization).toMatch(/^AWS4-HMAC-SHA256 /);
      operations.push(req.method!);
      const path = req.url!.split('?')[0];
      if (req.method === 'PUT') {
        expect(req.headers['x-amz-server-side-encryption']).toBe('AES256');
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        objects.set(path, Buffer.concat(chunks));
        res.setHeader('ETag', '"synthetic"');
        res.end();
      } else if (req.method === 'GET') {
        const b = objects.get(path);
        if (!b) {
          res.statusCode = 404;
          res.end();
        } else {
          res.setHeader('Content-Length', b.length);
          res.end(b);
        }
      } else if (req.method === 'DELETE') {
        objects.delete(path);
        res.statusCode = 204;
        res.end();
      }
    });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as any).port,
    client = new S3Client({
      region: 'us-east-1',
      endpoint: `http://127.0.0.1:${port}`,
      forcePathStyle: true,
      maxAttempts: 1,
      credentials: {
        accessKeyId: 'SYNTHETIC_ONLY',
        secretAccessKey: 'synthetic-only-not-a-real-secret',
      },
    }),
    storage = new S3AttachmentStorage(client, 'synthetic'),
    id = key();
  try {
    await storage.put(id, bytes, 'application/pdf');
    expect(await storage.get(id)).toEqual(bytes);
    objects.set('/synthetic/' + id, Buffer.alloc(maxAttachmentBytes+1));
    await expect(storage.get(id)).rejects.toThrow('too large');
    await storage.remove(id);
    expect(operations).toEqual(['PUT', 'GET', 'GET', 'DELETE']);
    expect(objects.size).toBe(0);
  } finally {
    client.destroy();
    await new Promise<void>((r) => server.close(() => r()));
  }
});

it('validates large Base64 linearly and rejects misplaced padding', () => {
  expect(validAttachmentBase64(Buffer.alloc(maxAttachmentBytes).toString('base64'))).toBe(true);
  for (const v of ['====', 'a===', 'AA=A', 'AAAA\n', 'AA-+'])
    expect(validAttachmentBase64(v)).toBe(false);
});
