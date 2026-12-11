import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import PizZip from 'pizzip';
import { baghdadDay } from '../../packages/config/src/clinic-time';
import { provisionTestClient } from './client-fixture';

const wordType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function sampleTemplate() {
  const zip = new PizZip();
  zip.file(
    '[Content_Types].xml',
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="xml" ContentType="application/xml"/>
    <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  </Types>`,
  );
  zip.file(
    '_rels/.rels',
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
  </Relationships>`,
  );
  const paragraphs = ['نموذج وصفة تجريبي', '{clinic}', '{patient}', '{prescription}'];
  zip.file(
    'word/document.xml',
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>
    ${paragraphs.map((line) => `<w:p><w:pPr><w:bidi/></w:pPr><w:r><w:t>${line}</w:t></w:r></w:p>`).join('')}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr>
  </w:body></w:document>`,
  );
  return zip.generate({ type: 'nodebuffer' });
}

test('uploads a clinic Word template and prints a completed prescription using it', async ({
  page,
  request,
  baseURL,
}, info) => {
  await provisionTestClient(page.context(), baseURL!, {
    name: 'طبيب تجريبي',
    username: 'word-' + randomUUID(),
    password: 'testpass',
    organizationName: 'عيادة وهمية',
    branchName: 'فرع تجريبي',
  });
  const me = await (await page.request.get('/api/auth/me')).json();
  const workspace = me.workspaces[0];
  const root = `/api/organizations/${workspace.id}/clinic/${workspace.branches[0].id}`;
  const headers = { Origin: baseURL!, 'X-Clinicos-CSRF': '1' };
  const send = async (path: string, data: object, method = 'POST') => {
    const response = await page.request.fetch(`${root}/${path}`, { method, headers, data });
    expect(response.ok(), await response.text()).toBeTruthy();
    return response.json();
  };
  const { clinicName, branchName, branchId, organizationId, ...profile } = await (
    await page.request.get(`${root}/profile`)
  ).json();
  await send('profile', { ...profile, workdays: [0, 1, 2, 3, 4, 5, 6] }, 'PATCH');
  const template = sampleTemplate();
  const invalidUpload = { headers, data: { name: 'broken.docx', file: 'ZmFrZQ==' } };
  expect((await request.post(`${root}/prescription-template`, invalidUpload)).status()).toBe(401);
  expect((await page.request.post(`${root}/prescription-template`, invalidUpload)).status()).toBe(
    400,
  );
  const external = new PizZip(template);
  external.file(
    'word/_rels/document.xml.rels',
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
    <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="https://example.invalid/picture.png" TargetMode="External"/>
  </Relationships>`,
  );
  const rejected = await page.request.post(`${root}/prescription-template`, {
    headers,
    data: { name: 'external.docx', file: external.generate({ type: 'base64' }) },
  });
  expect(rejected.status()).toBe(400);

  await page.goto('/clinic');
  const go = async (name: string) => {
    const drawer = page.getByRole('button', { name: 'فتح القائمة', exact: true });
    if (await drawer.isVisible()) await drawer.click();
    await page.locator('.workspace-sidebar').getByRole('button', { name, exact: true }).click();
  };
  await go('إعدادات العيادة');
  const templateInput = page.getByLabel('ملف قالب الوصفة', { exact: true });
  await templateInput.setInputFiles({
    name: 'template.docx',
    mimeType: wordType,
    buffer: template,
  });
  await page.getByRole('button', { name: 'حفظ قالب الوصفة', exact: true }).click();
  await expect(page.getByText('تم حفظ قالب الوصفة.', { exact: true })).toBeVisible();
  expect(await (await page.request.get(`${root}/prescription-template`)).json()).toEqual({
    name: 'template.docx',
  });

  const patient = await send('patients', { name: 'مراجع تجريبي', phone: '07000000000' });
  const booking = await send('queue', { patientId: patient.id, day: baghdadDay(), walkIn: true });
  const visit = await send(`queue/${booking.id}/start`, {});
  const saved = await send(
    `visits/${visit.id}`,
    {
      version: visit.version,
      reason: 'تاريخ تجريبي',
      examination: '',
      diagnosis: 'تشخيص تجريبي',
      plan: '',
      prescription: 'تعليمات الوصفة التجريبية',
      followUpPeriod: '',
      followUpDay: null,
      materials: [],
    },
    'PATCH',
  );
  await send(`visits/${visit.id}/complete`, { version: saved.version });
  await go('مساحة العمل');
  await page.getByRole('button', { name: 'سجل الزيارات', exact: true }).click();
  await page.getByRole('row').filter({ hasText: 'مراجع تجريبي' }).getByRole('button').click();
  await page.getByRole('button', { name: 'معاينة الوصفة', exact: true }).click();
  const preview = page.getByRole('dialog', { name: 'معاينة الوصفة', exact: true });
  const sheet = preview.locator('section.docx');
  await expect(sheet.getByText('نموذج وصفة تجريبي', { exact: true })).toBeVisible();
  await expect(sheet.getByText('مراجع تجريبي', { exact: true })).toBeVisible();
  await expect(sheet.getByText('تعليمات الوصفة التجريبية', { exact: true })).toBeVisible();
  await expect(preview.getByRole('button', { name: 'طباعة', exact: true })).toBeEnabled();
  if (info.project.name === 'desktop') {
    await page.emulateMedia({ media: 'print' });
    const pdf = await page.pdf({ format: 'A4', path: info.outputPath('word-prescription.pdf') });
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
    await page.emulateMedia({ media: 'screen' });
  }
  await preview.getByRole('button', { name: 'إغلاق المعاينة', exact: true }).click();
  await go('إعدادات العيادة');
  await page.getByRole('button', { name: 'استخدام التصميم الافتراضي', exact: true }).click();
  await expect(
    page.getByText('تمت استعادة تصميم الوصفة الافتراضي.', { exact: true }),
  ).toBeVisible();
  expect(await (await page.request.get(`${root}/prescription-template`)).json()).toEqual({
    name: null,
  });
  const standard = await (
    await page.request.get(`${root}/visits/${visit.id}/prescription/print`)
  ).json();
  expect(standard.wordDocument).toBeUndefined();
  expect(standard.legacyText).toBe('تعليمات الوصفة التجريبية');
});
