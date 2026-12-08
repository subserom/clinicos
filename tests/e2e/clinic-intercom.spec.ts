import 'dotenv/config';
import { chromium, expect, test, type Page } from '@playwright/test';
import { database } from '../../apps/api/src/database';
import { digest, hashPassword, token } from '../../apps/api/src/security';
import { baghdadDay } from '../../packages/config/src/clinic-time';
import { provisionTestClient } from './client-fixture';

function installSyntheticMicrophone(denyFirst: boolean) {
  let audio: AudioContext | undefined;
  navigator.mediaDevices.getUserMedia = async () => {
    if (denyFirst) {
      denyFirst = false;
      await new Promise((resolve) => setTimeout(resolve, 100));
      throw new DOMException('denied', 'NotAllowedError');
    }
    audio ??= new AudioContext();
    await audio.resume();
    const output = audio.createMediaStreamDestination();
    const tone = audio.createOscillator();
    tone.frequency.value = 440;
    const gain = audio.createGain();
    gain.gain.value = 0.1;
    tone.connect(gain).connect(output);
    tone.start();
    const track = output.stream.getAudioTracks()[0];
    const stop = track.stop.bind(track);
    track.stop = () => {
      tone.stop();
      stop();
    };
    return output.stream;
  };
}

function observeVoicePeers(relayOnly: boolean) {
  const peers: RTCPeerConnection[] = [];
  Object.assign(window, { voicePeers: peers });
  window.RTCPeerConnection = class extends RTCPeerConnection {
    constructor(configuration?: RTCConfiguration) {
      super(relayOnly ? { ...configuration, iceTransportPolicy: 'relay' } : configuration);
      peers.push(this);
    }
  };
}

function receivedAudio(page: Page) {
  return page.evaluate(async () => {
    const { voicePeers } = window as unknown as { voicePeers: RTCPeerConnection[] };
    const stats = await voicePeers.at(-1)?.getStats();
    const audio = Array.from(stats?.values() || []).find(
      (r) => r.type === 'inbound-rtp' && r.kind === 'audio',
    );
    return Number(audio?.totalAudioEnergy || 0);
  });
}

test('ClinicOS intercom sends audio only while held and stays isolated to the active clinic', async ({
  baseURL,
}, info) => {
  const mobile = info.project.name === 'mobile';
  const relayOnly = process.env.CLINICOS_E2E_FORCE_RELAY === '1';
  test.skip(info.project.name === 'tablet', 'The intercom uses the desktop and mobile projects');
  test.setTimeout(110_000);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    ignoreDefaultArgs: ['--mute-audio'],
  });
  const db = database();
  try {
    const device = mobile
      ? { isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } }
      : {};
    const doctor = await browser.newContext({ baseURL, ...device });
    await provisionTestClient(doctor, baseURL!, {
      name: 'طبيب النداء التجريبي',
      username: 'voice-doctor-' + crypto.randomUUID(),
      password: 'testpass',
      organizationName: 'عيادة النداء التجريبية',
      branchName: 'الفرع الأول',
    });
    const { workspaces } = await (await doctor.request.get('/api/auth/me')).json();
    const {
      id: org,
      branches: [{ id: branch }],
    } = workspaces[0];
    const sibling = await db.branch.create({ data: { organizationId: org, name: 'الفرع الآخر' } });
    const role = await db.role.findFirstOrThrow({
      where: { organizationId: org, systemKey: 'receptionist' },
    });
    const secretaryAt = async (site: string) => {
      const user = await db.user.create({
        data: {
          name: 'سكرتير تجريبي',
          username: 'voice-staff-' + crypto.randomUUID(),
          passwordHash: await hashPassword('testpass'),
        },
      });
      const member = await db.membership.create({
        data: {
          organizationId: org,
          userId: user.id,
          roleId: role.id,
        },
      });
      await db.membershipBranch.create({
        data: { organizationId: org, branchId: site, membershipId: member.id },
      });
      const raw = token();
      await db.session.create({
        data: {
          userId: user.id,
          tokenHash: digest(raw),
          expiresAt: new Date(Date.now() + 600_000),
        },
      });
      const context = await browser.newContext({ baseURL, ...device });
      await context.addCookies([{ name: 'clinicos_session', value: raw, url: baseURL! }]);
      const page = await context.newPage();
      await page.addInitScript(installSyntheticMicrophone, false);
      await page.addInitScript(observeVoicePeers, relayOnly);
      await page.goto('/clinic?org=' + org + '&branch=' + site);
      return page;
    };
    const receiver = await secretaryAt(branch);
    const outsider = await secretaryAt(sibling.id);
    const tools = receiver.getByRole('group', { name: 'أدوات جدول المراجعين' });
    const reply = tools.locator('.intercom-talk');
    await expect(reply).toHaveText('اضغط للتحدث');
    await expect(receiver.locator('.clinic-title .intercom-talk')).toHaveCount(0);
    await expect(receiver.locator('table .intercom-talk')).toHaveCount(0);
    const table = receiver.getByRole('region', { name: 'قائمة المراجعين' });
    expect(
      await table.evaluate((el) => el.previousElementSibling?.getAttribute('aria-label')),
    ).toBe('أدوات جدول المراجعين');
    expect((await reply.boundingBox())!.y).toBeLessThan((await table.boundingBox())!.y);
    await outsider.getByRole('button', { name: 'تفعيل النداء الصوتي' }).click();
    const root = '/api/organizations/' + org + '/clinic/' + branch;
    const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
    const rejected = await outsider.request.post(root + '/intercom', {
      headers,
      data: { tab: crypto.randomUUID(), type: 'sync', ready: true },
    });
    expect(rejected.status()).toBe(403);
    const send = async (path: string, data: object, method = 'POST') => {
      const response = await doctor.request.fetch(root + '/' + path, { method, headers, data });
      expect(response.ok()).toBeTruthy();
      return response.json();
    };
    const { clinicName, branchId, organizationId, branchName, ...profile } = await (
      await doctor.request.get(root + '/profile')
    ).json();
    await send('profile', { ...profile, workdays: [0, 1, 2, 3, 4, 5, 6] }, 'PATCH');
    const patient = await send('patients', { name: 'مراجع تجريبي للنداء', phone: '07000000000' });
    await send('queue', { day: baghdadDay(), patientId: patient.id, walkIn: true });

    const page = await doctor.newPage();
    await page.addInitScript(installSyntheticMicrophone, true);
    await page.addInitScript(observeVoicePeers, relayOnly);
    await page.goto('/clinic?org=' + org + '&branch=' + branch);
    const button = page.locator('.clinic-work-title-actions .intercom-talk');
    const styles = ['height', 'width', 'font-size', 'padding', 'background-color', 'color'];
    for (const property of styles)
      await expect(reply).toHaveCSS(
        property,
        await button.evaluate((el, prop) => getComputedStyle(el).getPropertyValue(prop), property),
      );
    const press = async () => {
      await button.hover();
      await page.mouse.down();
    };
    await press();
    await page.mouse.up();
    await expect(page.getByText(/رُفض إذن الميكروفون/)).toBeVisible();
    await press();
    await expect(button).toHaveText('اضغط للتحدث');
    await page.mouse.up();

    await press();
    await expect(page.getByText('السكرتير غير متاح', { exact: true })).toBeVisible();
    await page.mouse.up();
    await expect(outsider.getByText('الطبيب يتحدث', { exact: true })).toHaveCount(0);
    const ready = receiver.waitForResponse(
      (r) => r.url().endsWith('/intercom') && r.request().postDataJSON()?.ready === true,
    );
    await receiver.getByRole('button', { name: 'تفعيل النداء الصوتي' }).click();
    await ready;

    // Releasing while start is in flight must not open the microphone remotely.
    let finishStart!: () => void;
    const blocked = new Promise<void>((resolve) => {
      finishStart = resolve;
    });
    await page.route('**/intercom', async (route) => {
      if (route.request().postDataJSON()?.type === 'start') await blocked;
      await route.continue();
    });
    const starting = page.waitForRequest(
      (r) => r.url().endsWith('/intercom') && r.postDataJSON()?.type === 'start',
    );
    await press();
    await starting;
    await page.mouse.up();
    const cancelled = page.waitForResponse(
      (r) => r.url().endsWith('/intercom') && r.request().postDataJSON()?.type === 'stop',
    );
    finishStart();
    await cancelled;
    await page.unroute('**/intercom');
    await expect(receiver.getByText('الطبيب يتحدث', { exact: true })).toHaveCount(0);

    await page.locator('.workbench-queue-name').first().click();
    const title = page.getByRole('heading', { name: 'الزيارة الحالية — مراجع تجريبي للنداء' });
    await expect(title).toBeVisible();
    const autosave = page.waitForResponse(
      (r) => /\/visits\/[^/]+$/.test(r.url()) && r.request().method() === 'PATCH',
    );
    void autosave.catch(() => {});
    let save!: () => void;
    const heldSave = new Promise<void>((resolve) => {
      save = resolve;
    });
    await page.route('**/visits/*', async (route) => {
      if (route.request().method() === 'PATCH') await heldSave;
      await route.continue();
    });
    await page.getByLabel('التاريخ المرضي', { exact: true }).fill('ملاحظة اختبار الحفظ والاتصال');
    await press();
    await expect(button).toHaveText('جارٍ الإرسال', { timeout: 20000 });
    await expect(receiver.getByText('الطبيب يتحدث', { exact: true })).toBeVisible();
    await expect(button).toHaveCSS('animation-name', 'intercom-pulse');
    await expect.poll(() => receivedAudio(receiver), { timeout: 8000 }).toBeGreaterThan(0);
    const liveColor = await button.evaluate((el) => getComputedStyle(el).backgroundColor);
    const pulseDuration = await button.evaluate((el) => getComputedStyle(el).animationDuration);
    save();
    expect((await autosave).ok()).toBeTruthy();
    await expect(title).toBeVisible();
    const visitLog = page.getByRole('button', { name: 'سجل الزيارات', exact: true });
    const position = await visitLog.boundingBox();
    await page.locator('.clinic-title').screenshot({ path: info.outputPath('intercom-live.png') });
    if (process.env.CAPTURE_INTERCOM === '1') {
      for (let index = 0; index < 10; index++) {
        await page.locator('.clinic-title').screenshot({
          path: info.outputPath(`pulse-${index}.png`),
        });
      }
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(button).toHaveCSS('animation-name', 'none');
    expect((await visitLog.boundingBox())?.x).toBe(position?.x);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.mouse.up();
    await expect(button).toHaveText('اضغط للتحدث');
    await expect(receiver.getByText('الطبيب يتحدث', { exact: true })).toHaveCount(0);
    await expect(outsider.getByText('الطبيب يتحدث', { exact: true })).toHaveCount(0);
    await page.locator('.clinic-title').screenshot({ path: info.outputPath('intercom-ready.png') });

    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'dark';
    });
    await page.locator('.clinic-title').screenshot({ path: info.outputPath('intercom-dark.png') });
    const touch = mobile ? await receiver.context().newCDPSession(receiver) : undefined;
    const holdReply = async () => {
      await reply.scrollIntoViewIfNeeded();
      if (touch) {
        const box = (await reply.boundingBox())!;
        await touch.send('Input.dispatchTouchEvent', {
          type: 'touchStart',
          touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
        });
      } else {
        await reply.hover();
        await receiver.mouse.down();
      }
    };
    const releaseReply = async (cancel = false) => {
      if (touch)
        await touch.send('Input.dispatchTouchEvent', {
          type: cancel ? 'touchCancel' : 'touchEnd',
          touchPoints: [],
        });
      else await receiver.mouse.up();
    };
    const incomingReply = page.getByText('السكرتير يتحدث', { exact: true });
    await holdReply();
    await expect(reply).toHaveText('اضغط للتحدث');
    await releaseReply();
    await holdReply();
    await expect(reply).toHaveText('جارٍ الإرسال', { timeout: 20000 });
    await expect(reply).toHaveCSS('background-color', liveColor);
    await expect(reply).toHaveCSS('animation-name', 'intercom-pulse');
    await expect(reply).toHaveCSS('animation-duration', pulseDuration);
    await expect(incomingReply).toBeVisible();
    await expect.poll(() => receivedAudio(page), { timeout: 8000 }).toBeGreaterThan(0);
    await releaseReply();
    await expect(reply).toHaveText('اضغط للتحدث');
    await expect(reply).toHaveCSS('animation-name', 'none');
    await expect(incomingReply).toHaveCount(0);
    await tools.screenshot({ path: info.outputPath('secretary-intercom-ready.png') });

    await holdReply();
    await expect(reply).toHaveText('جارٍ الإرسال', { timeout: 20000 });
    if (mobile) await releaseReply(true);
    else await receiver.context().setOffline(true);
    await expect(reply).toHaveText('اضغط للتحدث');
    await expect(reply).toHaveCSS('animation-name', 'none');
    await expect(incomingReply).toHaveCount(0, { timeout: 15000 });
    if (!mobile) await releaseReply();
  } finally {
    await browser.close();
    await db.$disconnect();
  }
});
