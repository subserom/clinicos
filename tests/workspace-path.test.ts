import { expect, it } from 'vitest';
import type { Identity } from '../packages/contracts/src';
import { workspaceDestination } from '../apps/web/app/components/systems/workspace-path';

function member(...systems: string[]): Identity {
  return {
    user: { id: '1', username: 'test', name: 'Test', email: null, platformAdmin: false },
    workspaces: systems.map((system, i) => ({
      id: String(i),
      name: system,
      system,
      timezone: 'Asia/Baghdad',
      currency: 'IQD',
      locale: 'ar',
      roleName: 'Owner',
      permissions: ['workspace.view'],
      organizationWide: true,
      branches: [],
    })),
  };
}

it('routes single-system accounts consistently even with several organizations', () => {
  expect(workspaceDestination(member('ClinicOS'))).toBe('/clinic');
  expect(workspaceDestination(member('ClinicOS+'))).toBe('/complex');
  expect(workspaceDestination(member('PharmaOS', 'PharmaOS'))).toBe('/systems/PharmaOS');
  expect(workspaceDestination(member('VetOS'))).toBe('/vet');
  expect(workspaceDestination(member('LabOS'))).toBe('/systems/LabOS');
});

it('offers the system selector for mixed accounts and retains explicit management and invitations', () => {
  const mixed = member('ClinicOS', 'PharmaOS');
  expect(workspaceDestination(mixed)).toBe('/');
  expect(workspaceDestination(mixed, true)).toBeNull();
  expect(workspaceDestination(member())).toBeNull();
});

it('honors password changes and platform access ahead of management requests', () => {
  const me = member('VetOS');
  me.user.platformAdmin = true;
  expect(workspaceDestination(me, true)).toBe('/owner');
  me.user.mustChangePassword = true;
  expect(workspaceDestination(me, true)).toBe('/login');
});
