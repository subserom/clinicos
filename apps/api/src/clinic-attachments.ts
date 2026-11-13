import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID, createHash } from 'node:crypto';
import type { Request } from 'express';
import type { ClinicalService } from './clinic-service';
import { attachmentSchema } from '../../../packages/contracts/src/clinic';
import { audit, parse } from './service';
import { attachmentStorage } from './storage';
import { maxAttachmentBytes } from './storage/types';
const hash = (b: Buffer) => createHash('sha256').update(b).digest('hex');
export function attachmentBytes(data: { filename: string; mime: string; contentBase64: string }) {
  if (
    data.filename !== data.filename.trim() ||
    /[\\/<>:"|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(data.filename) ||
    data.filename.startsWith('.') ||
    data.filename.includes('..')
  )
    throw new BadRequestException('Invalid attachment filename');
  const ext = data.filename.split('.').at(-1)?.toLowerCase();
  if (
    !(data.mime === 'application/pdf'
      ? ext === 'pdf'
      : data.mime === 'image/png'
        ? ext === 'png'
        : ['jpg', 'jpeg'].includes(ext || ''))
  )
    throw new BadRequestException('File extension does not match its type');
  const bytes = Buffer.from(data.contentBase64, 'base64');
  if (!bytes.length || bytes.length > maxAttachmentBytes)
    throw new BadRequestException('Attachment too large');
  const valid =
    data.mime === 'application/pdf'
      ? bytes.subarray(0, 5).toString() === '%PDF-'
      : data.mime === 'image/png'
        ? bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (!valid) throw new BadRequestException('File signature does not match its type');
  return bytes;
}
export class ClinicAttachmentService {
  constructor(private clinical: ClinicalService) {}
  async upload(req: Request, org: string, branch: string, patientId: string, body: unknown) {
    const actor = await this.clinical.scope(req, org, branch, 'clinical.manage');
    if (actor.user.platformAdmin) throw new ForbiddenException();
    await this.clinical.patientIn(this.clinical.db, branch, patientId);
    const data = parse(attachmentSchema, body),
      bytes = attachmentBytes(data),
      checksum = hash(bytes),
      id = randomUUID(),
      key = `${org.toLowerCase()}/${branch.toLowerCase()}/${patientId.toLowerCase()}/${id}`,
      storage = attachmentStorage();
    if (data.requestKey) {
      const prior = await this.clinical.db.clinicalAttachment.findUnique({
        where: { branchId_requestKey: { branchId: branch, requestKey: data.requestKey } },
      });
      if (prior) {
        if (
          prior.organizationId !== org.toLowerCase() ||
          prior.patientId !== patientId.toLowerCase() ||
          prior.sha256 !== checksum ||
          prior.filename !== data.filename ||
          prior.mime !== data.mime
        )
          throw new ConflictException('Retry key reused');
        return {
          id: prior.id,
          filename: prior.filename,
          mime: prior.mime,
          createdAt: prior.createdAt,
        };
      }
    }
    try {
      await storage.put(key, bytes, data.mime);
      const verified = await storage.get(key);
      if (verified.length !== bytes.length || hash(verified) !== checksum)
        throw Error('Storage verification failed');
      return await this.clinical.locked(branch, async (tx) => {
        if (data.requestKey) {
          const prior = await tx.clinicalAttachment.findUnique({
            where: { branchId_requestKey: { branchId: branch, requestKey: data.requestKey } },
          });
          if (prior) throw new ConflictException('Retry key reused');
        }
        const row = await tx.clinicalAttachment.create({
          data: {
            id,
            organizationId: org,
            branchId: branch,
            patientId,
            filename: data.filename,
            mime: data.mime,
            contentBase64: null,
            storageKind: storage.kind,
            storageKey: key,
            byteSize: bytes.length,
            sha256: checksum,
            requestKey: data.requestKey,
            uploadedBy: actor.user.id,
          },
          select: { id: true, filename: true, mime: true, createdAt: true },
        });
        await audit(tx, org, actor.user.id, 'attachment.created', row.id, { branchId: branch });
        return row;
      });
    } catch (error) {
      // Commit acknowledgement can fail after the row became durable. Never delete
      // its object unless a fresh database read proves that no row references it.
      try {
        if (!(await this.clinical.db.clinicalAttachment.findUnique({ where: { id } })))
          await storage.remove(key);
      } catch {
        /* A private orphan is safer than deleting a possibly committed object. */
      }
      await audit(this.clinical.db, org, actor.user.id, 'attachment.upload.failed', id, {
        branchId: branch,
        outcome: 'failure',
      });
      if (error instanceof ConflictException) throw error;
      throw new ServiceUnavailableException('Attachment storage unavailable');
    }
  }
  async download(req: Request, org: string, branch: string, id: string) {
    const actor = await this.clinical.scope(req, org, branch, 'clinical.manage');
    if (actor.user.platformAdmin) throw new ForbiddenException();
    const row = await this.clinical.db.clinicalAttachment.findFirst({
      where: { id, organizationId: org, branchId: branch },
    });
    if (!row) throw new NotFoundException();
    await this.clinical.patientIn(this.clinical.db, branch, row.patientId);
    try {
      const bytes =
        row.storageKind === 'legacy'
          ? Buffer.from(row.contentBase64!, 'base64')
          : await attachmentStorage(row.storageKind).get(row.storageKey!);
      if (
        row.storageKind !== 'legacy' &&
        (bytes.length !== row.byteSize || hash(bytes) !== row.sha256)
      )
        throw Error('Storage integrity failure');
      await audit(this.clinical.db, org, actor.user.id, 'attachment.downloaded', id, {
        branchId: branch,
      });
      return { ...row, contentBase64: bytes.toString('base64') };
    } catch {
      await audit(this.clinical.db, org, actor.user.id, 'attachment.download.failed', id, {
        branchId: branch,
        outcome: 'failure',
      });
      throw new ServiceUnavailableException('Attachment storage unavailable');
    }
  }
}
