import { ClinicReportsController } from './clinic-reports';
import { ClinicNotificationsController } from './clinic-notifications';
import { ClinicAlerts } from './clinic-alerts';
import { ClinicalDocumentsController } from './clinical-documents';
import { MedicalFormsController } from './medical-forms';
import { WorkspaceToolsController } from './workspace-tools';
import 'reflect-metadata';
import { ComplexController } from './complex-controller';
import { SpecialistController } from './specialist-controller';
import { LabAttachmentsController } from './lab-attachments';
import { LabOperationsController } from './lab-operations';
import { PharmacyOperationsController } from './pharmacy-operations';
import { PharmacyReconciliationController } from './pharmacy-reconciliation';
import { SystemConnectionsController } from './system-connections';
import { SystemTransferSourceController } from './system-transfer-source';
import { SystemTransferTargetController } from './system-transfer-target';
import { ClinicSitesController } from './clinic-sites';
import { ClinicSurgeryController } from './clinic-surgery';
import { VetController } from './vet-controller';
import { VetAnimalsController } from './vet-animals';
import { VetVisitsController } from './vet-visits';
import { VetPreventionController } from './vet-prevention';
import { VetDiagnosticsController } from './vet-diagnostics';
import { VetStockController } from './vet-stock';
import { VetSurgeryController } from './vet-surgery';
import { VetFarmsController } from './vet-farms';
import { VetFinanceController, VetReportsController } from './vet-finance';
import { systemAccess } from './system-access';
import { systemSchema, labSpecialties } from '../../../packages/contracts/src/platform';
import { type SessionRequest, authenticate } from './security';
import { parse } from './service';
import { z } from 'zod';
import { PlatformService } from './platform-service';
import { PlatformController } from './platform-controller';
import {
  ArgumentsHost,
  Body,
  Catch,
  Controller,
  ExceptionFilter,
  ForbiddenException,
  Get,
  HttpException,
  Inject,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { APP_GUARD, NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { Throttle, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ApiBody, ApiCookieAuth, ApiHeader, DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { Request, Response, NextFunction } from 'express';
import { ClinicService } from './service';
import { ClinicalService } from './clinic-service';
import { ClinicalController } from './clinic-controller';
import { ClinicIntercomController } from './clinic-intercom';
import { resolveAppOrigin, secureCookies } from '../../../packages/config/src/origin';
import { assertDeveloperConfiguration, developerDemoEmail } from './developer-config';

@Catch()
class SafeErrors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    if (error instanceof HttpException) {
      res.status(error.getStatus()).json(error.getResponse());
      return;
    }
    if (typeof error === 'object' && error !== null && 'type' in error) {
      if (error.type === 'entity.too.large') {
        res.status(413).json({ code: 'PAYLOAD_TOO_LARGE', message: 'Request is too large' });
        return;
      }
      if (error.type === 'entity.parse.failed') {
        res.status(400).json({ code: 'VALIDATION', message: 'Invalid JSON' });
        return;
      }
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      res.status(409).json({ code: 'CONFLICT', message: 'Record already exists' });
      return;
    }
    // Avoid logging errors which can include SQL parameters, credentials, or medical data.
    console.error(
      JSON.stringify({
        event: 'request.failed',
        type: error instanceof Error ? error.name : 'unknown',
      }),
    );
    res.status(500).json({ code: 'INTERNAL', message: 'Request failed' });
  }
}
@ApiCookieAuth('session')
@ApiHeader({ name: 'X-Clinicos-CSRF', description: 'Required value: 1 on mutations' })
@Controller('api')
export class ApiController {
  constructor(@Inject(ClinicService) private readonly service: ClinicService) {}
  private cookie(res: Response, raw: string) {
    res.cookie('clinicos_session', raw, {
      httpOnly: true,
      sameSite: 'lax',
      secure: secureCookies(),
      path: '/',
      maxAge: 12 * 60 * 60 * 1000,
    });
  }
  @Get('auth/access') async access(
    @Req() req: SessionRequest,
    @Query('system') system: unknown,
    @Query('specialty') specialty: unknown,
  ) {
    const input = parse(
      z.object({ system: systemSchema, specialty: z.enum(labSpecialties).optional() }),
      { system, specialty },
    );
    const user = await authenticate(this.service.db, req);
    if (user.platformAdmin) return { system: input.system, ready: false, owner: true };
    return systemAccess(this.service.db, user.id, input.system, input.specialty);
  }
  @Get('health') async health() {
    await this.service.db.$queryRaw`SELECT 1`;
    return { status: 'ok' };
  }
  @Post('auth/register')
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  register() {
    throw new ForbiddenException({
      code: 'SELF_REGISTRATION_DISABLED',
      message: 'Clinic accounts are created by the platform administrator',
    });
  }
  @Post('auth/signup')
  @Throttle({ default: { limit: 8, ttl: 60000 } })
  async signup(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    this.cookie(res, await this.service.signup(body));
    return { ok: true };
  }
  @Post('auth/login')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['username', 'password'],
      properties: { username: { type: 'string' }, password: { type: 'string' } },
    },
  })
  async login(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    this.cookie(res, await this.service.login(body));
    return { ok: true };
  }
  @Post('auth/logout') async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.service.logout(req);
    res.clearCookie('clinicos_session', {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: secureCookies(),
    });
    return { ok: true };
  }
  @Get('auth/me') me(@Req() r: Request) {
    return this.service.me(r);
  }
  @Post('auth/change-password')
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  async changePassword(
    @Req() r: Request,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.service.changePassword(r, body);
    res.clearCookie('clinicos_session', {
      path: '/',
      httpOnly: true,
      sameSite: 'lax',
      secure: secureCookies(),
    });
    return result;
  }
  @Get('auth/browser-origin') browserOrigin() {
    return process.env.NODE_ENV === 'development' ? { configuredOrigin: resolveAppOrigin() } : {};
  }
  @Get('auth/developer-access') developerAccess() {
    const enabled = !!developerDemoEmail();
    return enabled && process.env.CODESPACES === 'true'
      ? { enabled, configuredOrigin: resolveAppOrigin() }
      : { enabled };
  }
  @Post('auth/developer-login')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async developerLogin(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    this.cookie(res, await this.service.developerLogin(body));
    return { ok: true };
  }
  @Post('organizations') organization(@Req() r: Request, @Body() b: unknown) {
    return this.service.organization(r, b);
  }
  @Get('organizations/:id/dashboard') dashboard(
    @Req() r: Request,
    @Param('id') id: string,
    @Query('branchId') branch?: string,
  ) {
    return this.service.dashboard(r, id, branch);
  }
  @Get('organizations/:id/branches') branches(@Req() r: Request, @Param('id') id: string) {
    return this.service.branches(r, id);
  }
  @Post('organizations/:id/branches') branch(
    @Req() r: Request,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.service.branches(r, id, b);
  }
  @Get('organizations/:id/roles') roles(@Req() r: Request, @Param('id') id: string) {
    return this.service.roles(r, id);
  }
  @Post('organizations/:id/roles') role(
    @Req() r: Request,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.service.roles(r, id, b);
  }
  @Get('organizations/:id/members') members(
    @Req() r: Request,
    @Param('id') id: string,
    @Query('page') page?: string,
  ) {
    return this.service.members(r, id, page);
  }
  @Patch('organizations/:id/members/:memberId') updateMember(
    @Req() r: Request,
    @Param('id') id: string,
    @Param('memberId') memberId: string,
    @Body() b: unknown,
  ) {
    return this.service.updateMember(r, id, memberId, b);
  }
  @Post('organizations/:id/invitations') invite(
    @Req() r: Request,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.service.invite(r, id, b);
  }
  @Post('invitations/accept') accept(@Req() r: Request, @Body() b: unknown) {
    return this.service.accept(r, b);
  }
  @Patch('organizations/:id/settings') settings(
    @Req() r: Request,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.service.settings(r, id, b);
  }
  @Get('organizations/:id/audit') audit(
    @Req() r: Request,
    @Param('id') id: string,
    @Query('page') page?: string,
  ) {
    return this.service.audits(r, id, page);
  }
  @Get('platform/organizations') platform(@Req() r: Request, @Query('page') page?: string) {
    return this.service.platform(r, page);
  }
  @Get('platform/clients') clients(@Req() r: Request, @Query('page') page?: string) {
    return this.service.platformClients(r, page);
  }
  @Post('platform/clients')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  provisionClient(@Req() r: Request, @Body() b: unknown) {
    return this.service.provisionClient(r, b);
  }
}
@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 180 }])],
  controllers: [
    MedicalFormsController,
    ClinicalDocumentsController,
    ClinicReportsController,
    ClinicNotificationsController,
    WorkspaceToolsController,
    ComplexController,
    SpecialistController,
    PharmacyOperationsController,
    PharmacyReconciliationController,
    SystemConnectionsController,
    SystemTransferSourceController,
    SystemTransferTargetController,
    LabOperationsController,
    LabAttachmentsController,
    ApiController,
    ClinicalController,
    ClinicIntercomController,
    PlatformController,
    ClinicSitesController,
    ClinicSurgeryController,
    VetController,
    VetAnimalsController,
    VetVisitsController,
    VetPreventionController,
    VetDiagnosticsController,
    VetStockController,
    VetSurgeryController,
    VetFarmsController,
    VetFinanceController,
    VetReportsController,
  ],
  providers: [
    ClinicService,
    ClinicalService,
    ClinicAlerts,
    PlatformService,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
class AppModule {}
export async function createApp() {
  assertDeveloperConfiguration();
  const appOrigin = resolveAppOrigin();
  // Private development may use different forwarded browser addresses. Keep JSON/custom-header
  // CSRF enforcement; production and test continue to require the exact configured Origin.
  const enforceExactOrigin = process.env.NODE_ENV !== 'development';
  if (
    process.env.NODE_ENV === 'production' &&
    (process.env.COOKIE_SECURE !== 'true' || !appOrigin.startsWith('https://'))
  )
    throw new Error('Production requires HTTPS and secure cookies');
  const app = await NestFactory.create(AppModule, new ExpressAdapter(), {
    logger: false,
    bodyParser: false,
    abortOnError: false,
  });
  const express = await import('express');
  app.use(helmet());
  app.use(cookieParser());
  // Only uploads and branch stocktakes need larger JSON bodies.
  for (const [path, limit] of [
    ['/api/specialist/PharmaOS/:branch/operations/counts', 2 * 1024 * 1024],
    ['/api/specialist/PharmaOS/:branch/operations/drafts/count', 2 * 1024 * 1024],
    ['/api/vet/:org/branches/:branch/records/animals/:id/attachments', 7 * 1024 * 1024],
    ['/api/organizations/:org/clinic/:branch/patients/:id/attachments', 7 * 1024 * 1024],
    ['/api/specialist/LabOS/:branch/requests/:requestId/files', 7 * 1024 * 1024],
    ['/api/organizations/:org/clinic/:branch/prescription-template', 720 * 1024],
    ['/api/specialist/PharmaOS/:branch/prescription-template', 720 * 1024],
  ] as const) {
    app.use(path, (req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'POST') return next();
      if (
        (enforceExactOrigin && req.headers.origin !== appOrigin) ||
        req.headers['x-clinicos-csrf'] !== '1' ||
        !req.is('application/json')
      ) {
        res.status(403).json({ code: 'CSRF' });
        return;
      }
      return express.json({ limit })(req, res, next);
    });
  }
  app.use('/api/organizations/:org/clinic/:branch', express.json({ limit: '128kb' }));
  app.use(express.json({ limit: '32kb' }));
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if (enforceExactOrigin && req.headers.origin !== appOrigin) {
        res.status(403).json({ code: 'CSRF_ORIGIN', message: 'Invalid request origin' });
        return;
      }
      if (req.headers['x-clinicos-csrf'] !== '1' || !req.is('application/json')) {
        res.status(403).json({ code: 'CSRF', message: 'Invalid CSRF header or content type' });
        return;
      }
    }
    next();
  });
  app.useGlobalFilters(new SafeErrors());
  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('ClinicOS foundation API')
      .setVersion('0.1.0')
      .addCookieAuth('clinicos_session', { type: 'apiKey', in: 'cookie' }, 'session')
      .build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));
  }
  app.enableShutdownHooks();
  await app.init();
  return app;
}
