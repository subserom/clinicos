import type { Identity, Workspace } from '../../../../../packages/contracts/src';

export function managementPath(org?: string) {
  const query = new URLSearchParams({ manage: '1' });
  if (org) query.set('org', org);
  return '/workspace?' + query;
}

// Only build internal destinations. The target page still verifies access to the system and site.
export function systemPath(system: string | undefined, branch?: string) {
  const query = branch ? '?branch=' + encodeURIComponent(branch) : '';
  switch (system) {
    case 'ClinicOS':
      return '/clinic';
    case 'ClinicOS+':
      return '/complex';
    case 'VetOS':
      return '/vet' + query;
    case 'PharmaOS':
    case 'LabOS':
      return '/systems/' + system + query;
    default:
      return '/';
  }
}

export function workspaceDestination(me: Identity, manage = false) {
  if (me.user.mustChangePassword) return '/login';
  if (me.user.platformAdmin) return '/owner';
  const { workspaces } = me;
  if (!workspaces.length) return null; // Accept an invitation without a membership yet.
  const system = workspaces[0].system;
  if (manage && workspaces.some((w) => w.system !== 'ClinicOS' && w.system !== 'ClinicOS+'))
    return null;
  if (!workspaces.every((w) => w.system === system)) return '/';
  return systemPath(system);
}

export function labWorkspaces(workspaces: Workspace[], branch?: string) {
  return workspaces.filter(
    (w) => w.system === 'LabOS' && w.branches.some((b) => !branch || b.id === branch),
  );
}
