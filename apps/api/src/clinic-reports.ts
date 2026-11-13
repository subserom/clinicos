import {
  Controller,
  Get,
  Param,
  Query,
  Req,
  Res,
  Inject,
  ForbiddenException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { ClinicalService } from './clinic-service';
import { parse, audit } from './service';
import { reportQuery } from '../../../packages/contracts/src/clinic-reports';
import { readReport, type ReportScope } from './clinic-reporting-core';
import { reportCSV } from './clinic-report-csv';
@Controller('api/organizations/:org/clinic/:branch/reports')
export class ClinicReportsController {
  constructor(@Inject(ClinicalService) private clinical: ClinicalService) {}
  private async scope(r: Request, o: string, b: string) {
    const a = await this.clinical.scope(r, o, b, ['clinical.manage', 'finance.manage']);
    if (a.user.platformAdmin || a.system !== 'ClinicOS') throw new ForbiddenException();
    return {
      ...a,
      reportScope: {
        org: o,
        branch: b,
        permissions: a.member.role.permissions,
      } satisfies ReportScope,
    };
  }
  @Get() async report(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Query() query: unknown,
  ) {
    const a = await this.scope(r, o, b),
      q = parse(reportQuery, query);
    return this.clinical.db.$transaction((tx) => readReport(tx, a.reportScope, q), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
      timeout: 30000,
    });
  }
  @Get('export.csv') async csv(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Query() query: unknown,
    @Res() res: Response,
  ) {
    const a = await this.scope(r, o, b),
      input = parse(
        z.strictObject({
          ...reportQuery.shape,
          kind: z.enum(['cashflow', 'visits']),
          format: z.enum(['json', 'csv']).default('csv'),
        }),
        query,
      ),
      { kind, format, ...filter } = input,
      q = parse(reportQuery, filter);
    if (
      !a.member.role.permissions.includes(
        kind === 'cashflow' ? 'finance.manage' : 'clinical.manage',
      )
    )
      throw new ForbiddenException();
    const data = await this.clinical.db.$transaction((tx) => readReport(tx, a.reportScope, q), {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 30000,
      }),
      csv = reportCSV(data, kind),
      filename = `clinicos-${kind}-${q.from}-${q.to}.csv`;
    await audit(this.clinical.db, o, a.user.id, 'clinic.report.exported', b, { branchId: b });
    res.setHeader('Cache-Control', 'no-store');
    if (format === 'json') return res.json({ filename, csv });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(csv);
  }
}
