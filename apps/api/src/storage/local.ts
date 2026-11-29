import { mkdir, writeFile, readFile, unlink, lstat } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { checkedKey, maxAttachmentBytes, type AttachmentStorage } from './types';
/** Private development directory: never inside Next public or a static HTTP route. */
export class LocalAttachmentStorage implements AttachmentStorage {
  readonly kind = 'local' as const;
  readonly root: string;
  constructor(root: string) {
    this.root = resolve(root);
    if (this.root.split(sep).includes('public'))
      throw Error('Public storage directory is forbidden');
  }
  private async path(key: string, create = false) {
    const target = resolve(this.root, checkedKey(key));
    if (relative(this.root, target).startsWith('..' + sep)) throw Error('Invalid storage path');
    if (create) await mkdir(this.root, { recursive: true, mode: 0o700 });
    let current = this.root;
    for (const part of ['', ...key.split('/').slice(0, -1)]) {
      current = resolve(current, part);
      if (create && part)
        await mkdir(current, { mode: 0o700 }).catch((e: NodeJS.ErrnoException) => {
          if (e.code !== 'EEXIST') throw e;
        });
      const stat = await lstat(current);
      if (stat.isSymbolicLink() || !stat.isDirectory()) throw Error('Unsafe storage directory');
    }
    return target;
  }
  async put(key: string, bytes: Buffer, _mime: string) {
    await writeFile(await this.path(key, true), bytes, { flag: 'wx', mode: 0o600 });
  }
  async get(key: string) {
    const path = await this.path(key);
    const stat = await lstat(path);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > maxAttachmentBytes)
      throw Error('Unsafe storage object');
    return readFile(path);
  }
  async remove(key: string) {
    try {
      await unlink(await this.path(key));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
  }
}
