import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { provisionTestClient } from './client-fixture';

async function clinic(page: Page, baseURL: string, label: string) {
  const username = 'clinic-copy-' + randomUUID();
  await provisionTestClient(page.context(), baseURL, {
    name: label,
    username,
    password: 'testpass',
    organizationName: label,
    branchName: 'موقع تجريبي',
  });
  const { workspaces } = await (await page.request.get('/api/auth/me')).json();
  const org = workspaces[0];
  const root = `/api/organizations/${org.id}`;
  return { username, root, clinic: `${root}/clinic/${org.branches[0].id}` };
}

async function openCopies(page: Page) {
  await page.goto('/clinic');
  const drawer = page.locator('.workspace-drawer-toggle');
  if (page.viewportSize()!.width < 1150) await drawer.click();
  await page
    .locator('.workspace-sidebar')
    .getByRole('button', { name: 'إعدادات العيادات', exact: true })
    .click();
  await page.getByRole('tab', { name: 'إدارة البيانات', exact: true }).click();
  return page.getByRole('region', { name: 'نسخ البيانات إلى نظام آخر', exact: true });
}

test('a clinic owner can offer a copy to a second owner who explicitly accepts and downloads it', async ({
  page,
  browser,
  baseURL,
  request,
}) => {
  const recipientContext = await browser.newContext({ baseURL, viewport: page.viewportSize()! });
  try {
    const recipientPage = await recipientContext.newPage();
    const source = await clinic(page, baseURL!, 'العيادة المرسلة التجريبية');
    const recipient = await clinic(recipientPage, baseURL!, 'العيادة المستلمة التجريبية');
    const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
    const response = await page.request.post(`${source.clinic}/patients`, {
      headers,
      data: { name: 'مراجع نسخة تجريبية', phone: '07700000001' },
    });
    expect(response.status()).toBe(201);
    const patient = await response.json();
    const contentBase64 = Buffer.from('%PDF-1.4\n%%EOF').toString('base64');
    const attachment = await page.request.post(
      `${source.clinic}/patients/${patient.id}/attachments`,
      {
        headers,
        data: { filename: 'synthetic.pdf', mime: 'application/pdf', contentBase64 },
      },
    );
    expect(attachment.status(), await attachment.text()).toBe(201);
    const outgoing = await openCopies(page);
    await outgoing
      .getByLabel('اسم مستخدم الطبيب المستلم', { exact: true })
      .fill(recipient.username);
    const send = outgoing.getByRole('button', { name: 'إرسال نسخة البيانات', exact: true });
    await expect(send).toBeDisabled();
    await outgoing.getByRole('checkbox').check();
    await send.click();
    await expect(outgoing.getByRole('status')).toHaveText(
      'تم إرسال نسخة البيانات إلى حساب المستلم.',
    );
    await expect(outgoing.getByText('بانتظار موافقة المستلم')).toBeVisible();
    const inbox = await (await recipientPage.request.get(`${recipient.root}/data-copies`)).json();
    expect(inbox.incoming).toHaveLength(1);
    expect(inbox.incoming[0]).not.toHaveProperty('payload');
    const id = inbox.incoming[0].id;
    const accept = `${recipient.root}/data-copies/${id}/accept`;
    expect((await request.post(accept, { headers, data: { confirmed: true } })).status()).toBe(401);
    expect(
      (
        await page.request.post(`${source.root}/data-copies/${id}/accept`, {
          headers,
          data: { confirmed: true },
        })
      ).status(),
    ).toBe(404);
    const incoming = await openCopies(recipientPage);
    await expect(incoming.getByText('العيادة المرسلة التجريبية', { exact: true })).toBeVisible();
    const downloadPending = recipientPage.waitForEvent('download');
    await incoming.getByRole('button', { name: 'قبول وتنزيل النسخة', exact: true }).click();
    const download = await downloadPending;
    const data: Buffer[] = [];
    for await (const chunk of (await download.createReadStream())!) data.push(chunk);
    const backup = JSON.parse(Buffer.concat(data).toString('utf8'));
    expect(backup.format).toBe('ClinicOS-data-export');
    expect(backup.tables.patient).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: patient.id })]),
    );
    expect(backup.tables.clinicalAttachment).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          filename: 'synthetic.pdf',
          contentBase64,
        }),
      ]),
    );
    expect(JSON.stringify(backup)).not.toContain('passwordHash');
    expect((await page.request.get(`${source.clinic}/patients/${patient.id}`)).ok()).toBe(true);
    expect(await (await recipientPage.request.get(`${recipient.clinic}/patients`)).json()).toEqual(
      [],
    );
    await outgoing.getByRole('button', { name: 'إلغاء إتاحة النسخة', exact: true }).click();
    await expect(outgoing.getByRole('status')).toHaveText('تم إلغاء إتاحة النسخة.');
    expect(
      (await recipientPage.request.post(accept, { headers, data: { confirmed: true } })).status(),
    ).toBe(404);
  } finally {
    await recipientContext.close();
  }
});
