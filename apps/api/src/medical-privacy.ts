import { ForbiddenException } from '@nestjs/common';
export function mentalAccess(restricted: boolean, permissions: readonly string[], write = false) {
  if (
    restricted &&
    (!permissions.includes('clinical.mental.read') ||
      (write && !permissions.includes('clinical.mental.write')))
  )
    throw new ForbiddenException('Mental health permission required');
}
export function mentalFilter(permissions: readonly string[]) {
  return permissions.includes('clinical.mental.read') ? {} : { mentalHealth: false };
}
