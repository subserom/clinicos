import type { ClinicDashboardSite } from '../../../../packages/contracts/src/clinic-sites';
import type { Api } from './shared';

export type Translate = (ar: string, en: string) => string;
export const siteLabel = (site: ClinicDashboardSite) =>
  site.name + ' — ' + (site.address || site.organizationName);
export function clinicLink(
  site: Pick<ClinicDashboardSite, 'id' | 'org'>,
  query: Record<string, string> = {},
) {
  return '/clinic?' + new URLSearchParams({ org: site.org, branch: site.id, ...query });
}

export const clinicApi: Api = async (path, body, method) => {
  const res = await fetch('/api/' + path, {
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
    method: method || (body === undefined ? 'GET' : 'POST'),
    ...(body === undefined
      ? {}
      : {
          headers: { 'Content-Type': 'application/json', 'X-Clinicos-CSRF': '1' },
          body: JSON.stringify(body),
        }),
  });
  if (!res.ok) throw Object.assign(new Error(), { status: res.status });
  return res.json();
};
