/** Shared decoded limit; Base64 is transport only, never new database storage. */
export const maxAttachmentBytes = 5 * 1024 * 1024;
export const maxAttachmentBase64 = 4 * Math.ceil(maxAttachmentBytes / 3);
/** Linear validation avoids recursive-regexp stack exhaustion on multi-MiB inputs. */
export function validAttachmentBase64(value: string) {
  if (!value.length || value.length % 4 !== 0 || value.length > maxAttachmentBase64) return false;
  const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  return !/[^A-Za-z0-9+/]/.test(value.slice(0, value.length - padding));
}
