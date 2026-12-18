import { chromium, expect, test, type Page } from '@playwright/test';
import { database } from '../../apps/api/src/database';
import { digest, hashPassword, token } from '../../apps/api/src/security';
import { provisionSystemEntity } from './specialist-fixture';

function observePeers(relayOnly: boolean) {
  const peers: RTCPeerConnection[] = [];
  const microphone = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  const voice = { microphoneReady: false };
  Object.assign(window, { vetTestVoicePeers: peers, vetTestVoice: voice });
  navigator.mediaDevices.getUserMedia = async (constraints) => {
    const stream = await microphone(constraints);
    voice.microphoneReady = true;
    return stream;
  };
  const Original = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Original {
    constructor(configuration?: RTCConfiguration) {
      super(relayOnly ? { ...configuration, iceTransportPolicy: 'relay' } : configuration);
      peers.push(this);
    }
  };
}
async function energy(page: Page) {
  return page.evaluate(async () => {
    const { vetTestVoicePeers } = window as unknown as { vetTestVoicePeers: RTCPeerConnection[] };
    const stats = await vetTestVoicePeers.at(-1)?.getStats();
    return Number(
      Array.from(stats?.values() ?? []).find(
        (row) => row.type === 'inbound-rtp' && row.kind === 'audio',
      )?.totalAudioEnergy || 0,
    );
  });
}

test('VetOS uses the shared voice controls and branch-scoped signaling', async ({
  baseURL,
}, info) => {
  test.setTimeout(95000);
  const mobile = info.project.name === 'mobile';
  const relayOnly = process.env.CLINICOS_E2E_FORCE_RELAY === '1';
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    ignoreDefaultArgs: ['--mute-audio'],
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  const db = database();
  try {
    const device = mobile
      ? { isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } }
      : {};
    const doctor = await browser.newContext({ baseURL, permissions: ['microphone'], ...device });
    await provisionSystemEntity(doctor, baseURL!, 'VetOS');
    const {
      workspaces: [
        {
          id: org,
          branches: [{ id: branch }],
        },
      ],
    } = await (await doctor.request.get('/api/auth/me')).json();
    const reception = await browser.newContext({ baseURL, permissions: ['microphone'], ...device });
    const role = await db.role.findUniqueOrThrow({
      where: { organizationId_systemKey: { organizationId: org, systemKey: 'receptionist' } },
    });
    const employee = await db.user.create({
      data: {
        name: 'موظف استقبال اصطناعي',
        username: 'vet-intercom-' + crypto.randomUUID(),
        passwordHash: await hashPassword('testpass'),
      },
    });
    await db.membership.create({
      data: {
        organizationId: org,
        userId: employee.id,
        roleId: role.id,
        branches: { create: { branchId: branch } },
      },
    });
    const raw = token();
    await db.session.create({
      data: {
        userId: employee.id,
        tokenHash: digest(raw),
        expiresAt: new Date(Date.now() + 600000),
      },
    });
    await reception.addCookies([{ name: 'clinicos_session', value: raw, url: baseURL! }]);
    const [clinician, desk] = await Promise.all([doctor.newPage(), reception.newPage()]);
    for (const page of [clinician, desk]) await page.addInitScript(observePeers, relayOnly);
    const root = '/vet?org=' + org + '&branch=' + branch + '&view=';
    await Promise.all([clinician.goto(root + 'work'), desk.goto(root + 'queue')]);
    const doctorTalk = clinician.locator('.vet-work-toolbar .intercom-talk');
    const staffTalk = desk.locator('.vet-queue-toolbar .intercom-talk');
    await expect(doctorTalk).toHaveText('اضغط للتحدث');
    await expect(staffTalk).toHaveText('اضغط للتحدث');
    await expect(desk.locator('table .intercom-talk')).toHaveCount(0);
    for (const property of ['height', 'width', 'font-size', 'color', 'background-color'])
      await expect(staffTalk).toHaveCSS(
        property,
        await doctorTalk.evaluate(
          (el, key) => getComputedStyle(el).getPropertyValue(key),
          property,
        ),
      );

    await Promise.all([
      desk.waitForResponse(
        (res) => res.url().endsWith('/intercom') && res.request().postDataJSON()?.ready === true,
      ),
      desk.getByRole('button', { name: 'تفعيل النداء الصوتي' }).click(),
    ]);
    const foreignBranch = await db.branch.create({
      data: { organizationId: org, name: 'فرع خارج صلاحية الاستقبال' },
    });
    const forbidden = await desk.request.post(
      '/api/vet/' + org + '/branches/' + foreignBranch.id + '/intercom',
      {
        headers: { Origin: baseURL!, 'X-Clinicos-CSRF': '1' },
        data: { type: 'sync', tab: crypto.randomUUID(), ready: true },
      },
    );
    expect(forbidden.status()).toBe(403);
    for (const [sender, button, receiver, direction] of [
      [clinician, doctorTalk, desk, 'الطبيب يتحدث'],
      [desk, staffTalk, clinician, 'السكرتير يتحدث'],
    ] as const) {
      const touch = mobile ? await sender.context().newCDPSession(sender) : undefined;
      const hold = async () => {
        await button.scrollIntoViewIfNeeded();
        if (touch) {
          const spot = (await button.boundingBox())!;
          await touch.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [{ x: spot.x + spot.width / 2, y: spot.y + spot.height / 2 }],
          });
        } else {
          await button.hover();
          await sender.mouse.down();
        }
      };
      const release = async (cancel = false) => {
        if (touch)
          await touch.send('Input.dispatchTouchEvent', {
            type: cancel ? 'touchCancel' : 'touchEnd',
            touchPoints: [],
          });
        else await sender.mouse.up();
      };
      await hold();
      await sender.waitForFunction(
        () =>
          (window as unknown as { vetTestVoice: { microphoneReady: boolean } }).vetTestVoice
            .microphoneReady,
      );
      await expect(button).toHaveText('اضغط للتحدث');
      await release();
      const [started] = await Promise.all([
        sender.waitForResponse(
          (response) =>
            response.url().endsWith('/intercom') &&
            response.request().postDataJSON()?.type === 'start',
        ),
        hold(),
      ]);
      expect(await started.json()).toMatchObject({ code: 'ok' });
      if (relayOnly) {
        await expect(button).toHaveText('جارٍ الإرسال', { timeout: 22000 });
        await expect(button).toHaveCSS('animation-name', 'intercom-pulse');
        await expect(receiver.getByText(direction, { exact: true })).toBeVisible();
        await expect.poll(() => energy(receiver), { timeout: 8000 }).toBeGreaterThan(0);
      }
      const [stopped] = await Promise.all([
        sender.waitForResponse(
          (response) =>
            response.url().endsWith('/intercom') &&
            response.request().postDataJSON()?.type === 'stop',
        ),
        release(sender === desk),
      ]);
      expect(await stopped.json()).toMatchObject({ code: 'ok' });
      await expect(button).toHaveText('اضغط للتحدث');
      await expect(button).toHaveCSS('animation-name', 'none');
      await expect(receiver.getByText(direction, { exact: true })).toHaveCount(0);
    }
    await desk
      .locator('.vet-queue-toolbar')
      .screenshot({ path: info.outputPath('vet-intercom.png') });
  } finally {
    await browser.close();
    await db.$disconnect();
  }
});
