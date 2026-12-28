import { HttpException, NotFoundException } from '@nestjs/common';
import { ApiController } from './app';
import { ClinicalService } from './clinic-service';
import { ClinicSitesController } from './clinic-sites';
import { ComplexController } from './complex-controller';
import { ClinicService } from './service';
import { SpecialistController } from './specialist-controller';
import { VetController } from './vet-controller';
import { WorkspaceToolsController } from './workspace-tools';

export { createApp } from './app';

// Only the server-rendered workspace reads are available here. Reuse each
// controller's session, tenant, subscription, branch and permission checks.
async function read(service: ClinicService, token: string, url: string) {
  const [path, query] = url.split('?');
  const params = new URLSearchParams(query);
  const specialty = params.get('specialty') ?? undefined;
  const req = { cookies: { clinicos_session: token }, path, url };
  switch (path) {
    case '/api/auth/me':
      return service.me(req);
    case '/api/auth/access':
      return new ApiController(service).access(req, params.get('system'), specialty);
    case '/api/clinic-sites':
      return new ClinicSitesController(service, new ClinicalService(service)).directory(req);
    case '/api/vet/clinics':
      return new VetController(service).clinics(req);
  }
  const specialist = /^\/api\/specialist\/(PharmaOS|LabOS)\/([\da-f-]+)$/i.exec(path);
  if (specialist)
    return new SpecialistController(service).data(req, specialist[1], specialist[2], specialty);
  const complex = /^\/api\/complex\/([\da-f-]+)$/i.exec(path);
  if (complex)
    return new ComplexController(service).data(req, complex[1], params.get('day') ?? undefined);
  const vet = /^\/api\/vet\/([\da-f-]+)\/branches\/([\da-f-]+)$/i.exec(path);
  if (vet) return new VetController(service).get(req, vet[1], vet[2]);
  const waiting = /^\/api\/organizations\/([\da-f-]+)\/waiting-display$/i.exec(path);
  if (waiting)
    return new WorkspaceToolsController(service, new ClinicalService(service)).waiting(
      req,
      waiting[1],
      params.get('branch') ?? undefined,
    );
  throw new NotFoundException();
}

// Share the connection pool, never the result of a user's session lookup.
let service: ClinicService | undefined;
export async function hostedSessionGet(token: string, path: string) {
  service ??= new ClinicService();
  try {
    const data = await read(service, token, path);
    // Match the JSON wire format, including dates and Prisma decimal values.
    return { ok: true, data: JSON.parse(JSON.stringify(data)) } as const;
  } catch (error) {
    if (!(error instanceof HttpException)) throw error;
    return { ok: false, status: error.getStatus() } as const;
  }
}
