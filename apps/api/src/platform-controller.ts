import { Controller, Get, Post, Patch, Body, Req, Param, Query, Inject } from '@nestjs/common';
import type { Request } from 'express';
import { PlatformService } from './platform-service';
@Controller('api/platform')
export class PlatformController {
  constructor(@Inject(PlatformService) readonly service: PlatformService) {}
  @Get('overview') overview(@Req() r: Request) {
    return this.service.overview(r);
  }
  @Get('entities') entities(@Req() r: Request, @Query() q: Record<string, unknown>) {
    return this.service.entities(r, q);
  }
  @Post('entities') create(@Req() r: Request, @Body() b: unknown) {
    return this.service.createEntity(r, b);
  }
  @Patch('entities/:id') update(@Req() r: Request, @Param('id') id: string, @Body() b: unknown) {
    return this.service.updateEntity(r, id, b);
  }
  @Post('entities/:id/periods') period(
    @Req() r: Request,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.service.period(r, id, b);
  }
  @Post('entities/:id/receipts') receipt(
    @Req() r: Request,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.service.receipt(r, id, b);
  }
  @Get('accounts') accounts(@Req() r: Request, @Query() q: Record<string, unknown>) {
    return this.service.accounts(r, q);
  }
  @Post('accounts') account(@Req() r: Request, @Body() b: unknown) {
    return this.service.createAccount(r, b);
  }
  @Patch('accounts/:id') updateAccount(
    @Req() r: Request,
    @Param('id') id: string,
    @Body() b: unknown,
  ) {
    return this.service.updateAccount(r, id, b);
  }
  @Post('accounts/:id/reset') reset(@Req() r: Request, @Param('id') id: string) {
    return this.service.reset(r, id);
  }
  @Get('events') events(@Req() r: Request, @Query() q: Record<string, unknown>) {
    return this.service.events(r, q);
  }
  @Get('config') config(@Req() r: Request) {
    return this.service.config(r);
  }
  @Patch('config') save(@Req() r: Request, @Body() b: unknown) {
    return this.service.updateConfig(r, b);
  }
  @Get('sessions') sessions(@Req() r: Request) {
    return this.service.sessions(r);
  }
  @Post('sessions/revoke-others') revoke(@Req() r: Request) {
    return this.service.revokeOthers(r);
  }
}
