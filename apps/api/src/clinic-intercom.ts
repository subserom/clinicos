import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Inject,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { createHmac, randomUUID } from 'node:crypto';
import type { Request } from 'express';
import { z } from 'zod';
import { ClinicalService } from './clinic-service';
import { digest } from './security';
import { vetBranchScope } from './vet-animals';

const id = z.uuid();
const signal = z
  .string()
  .max(24000)
  .refine(
    (sdp) =>
      sdp.startsWith('v=0') && (sdp.match(/^m=/gm) || []).length === 1 && /^m=audio /m.test(sdp),
  );
const packet = z.discriminatedUnion('type', [
  z.object({ type: z.literal('sync'), tab: id, ready: z.boolean() }),
  z.object({ type: z.literal('start'), tab: id, call: id }),
  z.object({ type: z.literal('offer'), tab: id, call: id, sdp: signal }),
  z.object({ type: z.literal('answer'), tab: id, call: id, sdp: signal }),
  z.object({ type: z.literal('heard'), tab: id, call: id }),
  z.object({ type: z.literal('live'), tab: id, call: id }),
  z.object({ type: z.literal('stop'), tab: id, call: id }),
  z.object({ type: z.literal('leave'), tab: id }),
]);
type Station = {
  user: string;
  room: string;
  role: 'doctor' | 'secretary';
  expires: number;
  ready: boolean;
};
type Call = {
  id: string;
  sender: string;
  receiver: string;
  deadline: number;
  offer?: string;
  answer?: string;
  heard: boolean;
  live?: boolean;
  receiverIce?: ReturnType<typeof iceServers>;
};
const leaseMs = 9_000;

function iceServers() {
  const urls = (value: string | undefined, protocol: RegExp) =>
    (value || '')
      .split(',')
      .map((url) => url.trim())
      .filter((url) => protocol.test(url));
  const stun = urls(process.env.INTERCOM_STUN_URLS, /^stuns?:/);
  const turn = urls(process.env.INTERCOM_TURN_URLS, /^turns?:/);
  const servers: { urls: string[]; username?: string; credential?: string }[] = [];
  if (stun.length) servers.push({ urls: stun });
  const secret = process.env.INTERCOM_TURN_SECRET;
  if (secret && turn.length) {
    const username = String(Math.floor(Date.now() / 1000) + 3600) + ':' + randomUUID();
    servers.push({
      urls: turn,
      username,
      credential: createHmac('sha1', secret).update(username).digest('base64'),
    });
  }
  return servers;
}

@Controller()
export class ClinicIntercomController {
  private readonly stations = new Map<string, Station>();
  private readonly calls = new Map<string, Call>();

  constructor(@Inject(ClinicalService) private readonly clinical: ClinicalService) {}

  @Post('api/organizations/:org/clinic/:branch/intercom')
  @Throttle({ default: { ttl: 60000, limit: 1200 } })
  async signal(
    @Req() request: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const actor = await this.clinical.scope(request, org, branch, [
      'clinical.manage',
      'queue.manage',
    ]);
    if (actor.system !== 'ClinicOS') throw new ForbiddenException();
    const role = actor.member.role.permissions.includes('clinical.manage') ? 'doctor' : 'secretary';
    return this.handleSignal(request, body, 'ClinicOS:' + org + ':' + branch, actor.user.id, role);
  }

  @Post('api/vet/:org/branches/:branch/intercom')
  @Throttle({ default: { ttl: 60000, limit: 1200 } })
  async vetSignal(
    @Req() request: Request,
    @Param('org') org: string,
    @Param('branch') branch: string,
    @Body() body: unknown,
  ) {
    const actor = await vetBranchScope(this.clinical.db, request, org, branch, 'queue.manage');
    const role = actor.permissions.includes('vet.animals.medical.write') ? 'doctor' : 'secretary';
    return this.handleSignal(request, body, 'VetOS:' + org + ':' + branch, actor.userId, role);
  }

  private handleSignal(request: Request, body: unknown, room: string, userId: string, role: Station['role']) {
    const parsed = packet.safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    const p = parsed.data;
    // Include the authenticated session in the station key. A tab ID is not a credential.
    const stationId = digest(request.cookies.clinicos_session) + ':' + room + ':' + p.tab;
    const now = Date.now();
    for (const [key, station] of this.stations) {
      if (station.expires <= now) this.stations.delete(key);
    }
    for (const [key, call] of this.calls) {
      if (
        call.deadline <= now ||
        !this.stations.has(call.sender) ||
        !this.stations.has(call.receiver)
      )
        this.calls.delete(key);
    }
    const station = this.stations.get(stationId);
    if (p.type !== 'sync' && (station?.room !== room || station.role !== role))
      return { code: 'offline' };
    if (p.type === 'sync') {
      if (station && (station.room !== room || station.role !== role)) {
        const previousCall = this.calls.get(station.room);
        if (previousCall && [previousCall.sender, previousCall.receiver].includes(stationId))
          this.calls.delete(station.room);
      }
      if (!station && this.stations.size >= 1000) return { code: 'busy' };
      this.stations.set(stationId, {
        user: userId,
        room,
        role,
        expires: now + leaseMs,
        ready: p.ready,
      });
      const call = this.calls.get(room);
      if (!call || (call.sender !== stationId && call.receiver !== stationId))
        return { code: 'ok' };
      const receiver = call.receiver === stationId;
      if (receiver && !p.ready) {
        this.calls.delete(room);
        return { code: 'ok' };
      }
      return {
        code: 'ok',
        ice:
          receiver && call.offer && !call.answer ? (call.receiverIce ??= iceServers()) : undefined,
        call: {
          id: call.id,
          incoming: receiver,
          heard: call.heard,
          live: !!call.live,
          sdp: receiver ? call.offer : call.answer,
        },
      };
    }
    const call = this.calls.get(room);
    if (p.type === 'leave') {
      this.stations.delete(stationId);
      if (call && [call.sender, call.receiver].includes(stationId)) this.calls.delete(room);
      return { code: 'ok' };
    }
    if (p.type === 'start') {
      if (call) return { code: 'busy' };
      const receiver = Array.from(this.stations.entries()).find(
        ([, candidate]) =>
          candidate.room === room &&
          candidate.role !== role &&
          candidate.user !== userId &&
          candidate.ready,
      );
      if (!receiver) return { code: 'unavailable' };
      this.calls.set(room, {
        id: p.call,
        sender: stationId,
        receiver: receiver[0],
        deadline: now + 120_000,
        heard: false,
      });
      return { code: 'ok', ice: iceServers() };
    }
    if (!call || call.id !== p.call) return { code: 'ended' };
    const sender = call.sender === stationId;
    const receiver = call.receiver === stationId;
    if (!sender && !receiver) throw new ForbiddenException();
    if (p.type === 'stop') this.calls.delete(room);
    if (p.type === 'offer' && sender && !call.offer) call.offer = p.sdp;
    if (p.type === 'answer' && receiver && call.offer && !call.answer) call.answer = p.sdp;
    if (p.type === 'heard' && receiver && call.answer) call.heard = true;
    if (p.type === 'live' && sender && call.heard) call.live = true;
    return { code: 'ok' };
  }
}
