export interface AttachmentStorage {
  readonly kind: 'local' | 's3';
  put(key: string, bytes: Buffer, mime: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export function checkedKey(key: string) {
  if (!new RegExp(`^${uuid}/${uuid}/${uuid}/${uuid}$`).test(key))
    throw Error('Invalid storage key');
  return key;
}
export { maxAttachmentBytes } from '../../../../packages/contracts/src/attachments';
