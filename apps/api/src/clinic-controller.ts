import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ClinicalService } from './clinic-service';

@Controller('api/organizations/:org/clinic/:branch')
export class ClinicalController {
  constructor(@Inject(ClinicalService) private readonly service: ClinicalService) {}
  @Get('profile') profile(@Req() r: Request, @Param('org') o: string, @Param('branch') b: string) {
    return this.service.profile(r, o, b);
  }
  @Patch('profile') settings(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Body() v: unknown,
  ) {
    return this.service.profile(r, o, b, v);
  }
  @Get('prescription-template') prescriptionTemplate(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
  ) {
    return this.service.prescriptionTemplate(r, o, b);
  }
  @Post('prescription-template') uploadPrescriptionTemplate(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Body() v: unknown,
  ) {
    return this.service.prescriptionTemplate(r, o, b, v);
  }
  @Delete('prescription-template') removePrescriptionTemplate(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
  ) {
    return this.service.prescriptionTemplate(r, o, b);
  }
  @Get('communication-settings') communicationSettings(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
  ) {
    return this.service.communicationSettings(r, o, b);
  }
  @Patch('communication-settings') saveCommunicationSettings(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Body() v: unknown,
  ) {
    return this.service.communicationSettings(r, o, b, v);
  }
  @Get('patients') patients(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Query() q: unknown,
  ) {
    return this.service.patients(r, o, b, q);
  }
  @Post('patients') addPatient(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Body() v: unknown,
  ) {
    return this.service.savePatient(r, o, b, v);
  }
  @Get('patients/:id') patient(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
  ) {
    return this.service.patient(r, o, b, id);
  }
  @Patch('patients/:id') updatePatient(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() v: unknown,
  ) {
    return this.service.savePatient(r, o, b, v, id);
  }
  @Get('patients/:id/exam-results') patientExamResults(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
  ) {
    return this.service.patientExamResults(r, o, b, id);
  }
  @Patch('patients/:id/health') health(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() v: unknown,
  ) {
    return this.service.health(r, o, b, id, v);
  }
  @Post('patients/:id/attachments') attachment(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() v: unknown,
  ) {
    return this.service.attachment(r, o, b, id, v);
  }
  @Get('attachments/:id') async download(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Query('format') format: string | undefined,
    @Res() res: Response,
  ) {
    const file = await this.service.download(r, o, b, id);
    if (format === 'json') {
      res.json({ downloadBase64: file.contentBase64, mime: file.mime });
      return;
    }
    res.setHeader('Content-Type', file.mime);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    );
    res.send(Buffer.from(file.contentBase64, 'base64'));
  }
  @Get('queue') queue(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Query('day') d?: string,
  ) {
    return this.service.queue(r, o, b, d);
  }
  @Get('work-queue') workQueue(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
  ) {
    return this.service.queue(r, o, b, undefined, true);
  }
  @Post('queue/:id/call') callPatient(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.service.callPatient(r, o, b, id, body);
  }
  @Get('patient-search') patientSearch(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Query() q: unknown,
  ) {
    return this.service.patientSearch(r, o, b, q);
  }
  @Get('schedule') schedule(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Query() q: unknown,
  ) {
    return this.service.schedule(r, o, b, q);
  }
  @Post('reception-bookings') receptionBooking(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Body() v: unknown,
  ) {
    return this.service.receptionBooking(r, o, b, v);
  }
  @Post('queue') book(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Body() v: unknown,
  ) {
    return this.service.booking(r, o, b, v);
  }
  @Patch('queue/:id') status(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() v: unknown,
  ) {
    return this.service.queueStatus(r, o, b, id, v);
  }
  @Get('follow-ups') followUps(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
  ) {
    return this.service.followUps(r, o, b);
  }
  @Post('queue/:id/start') start(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() v: unknown,
  ) {
    return this.service.start(r, o, b, id, v);
  }
  @Post('call-next') next(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Body() v: unknown,
  ) {
    return this.service.start(r, o, b, undefined, v);
  }
  @Get('visits') visits(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Query() q: unknown,
  ) {
    return this.service.visits(r, o, b, q);
  }
  @Get('visits/:id') visit(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
  ) {
    return this.service.visit(r, o, b, id);
  }
  @Patch('visits/:id') draft(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() v: unknown,
  ) {
    return this.service.draft(r, o, b, id, v);
  }
  @Post('visits/:id/complete') complete(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() v: unknown,
  ) {
    return this.service.complete(r, o, b, id, v);
  }
  @Post('visits/:id/corrections') correction(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() v: unknown,
  ) {
    return this.service.correction(r, o, b, id, v);
  }
  @Post('visits/:id/payments') payment(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() v: unknown,
  ) {
    return this.service.pay(r, o, b, id, v);
  }
  @Patch('visits/:id/discount') discount(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() v: unknown,
  ) {
    return this.service.discount(r, o, b, id, v);
  }
  @Get('materials') materials(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
  ) {
    return this.service.materials(r, o, b);
  }
  @Get('services') services(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
  ) {
    return this.service.services(r, o, b);
  }
  @Get('finance') finance(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Query() q: unknown,
  ) {
    return this.service.finance(r, o, b, q);
  }
  @Post('expenses') expense(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Body() v: unknown,
  ) {
    return this.service.expense(r, o, b, v);
  }
  @Post('expenses/:id/payments') payExpense(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Param('id') id: string,
    @Body() v: unknown,
  ) {
    return this.service.payExpense(r, o, b, id, v);
  }
  @Post('inventory') purchase(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Body() v: unknown,
  ) {
    return this.service.purchase(r, o, b, v);
  }
  @Get('overview') overview(
    @Req() r: Request,
    @Param('org') o: string,
    @Param('branch') b: string,
    @Query() d: unknown,
  ) {
    return this.service.overview(r, o, b, d);
  }
}
