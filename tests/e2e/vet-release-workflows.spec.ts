import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { addDays, baghdadDay } from '../../packages/config/src/clinic-time';
import { database } from '../../apps/api/src/database';
import { provisionSystemEntity } from './specialist-fixture';

const uuid = () => crypto.randomUUID();
const date = () => baghdadDay();
const timestamp = (offset: number) => new Date(Date.now() + offset * 60000).toISOString();
type TestRoute = (path: string, method?: string, data?: object, status?: number) => Promise<any>;

async function clinic(context: BrowserContext, page: Page, baseURL: string) {
  await provisionSystemEntity(context, baseURL, 'VetOS');
  const {
    workspaces: [
      {
        id: org,
        branches: [{ id: branch }],
      },
    ],
  } = await (await page.request.get('/api/auth/me')).json();
  const api: TestRoute = async (
    path,
    method = 'GET',
    data,
    status = method === 'POST' ? 201 : 200,
  ) => {
    const response = await page.request.fetch('/api/vet/' + org + '/branches/' + branch + path, {
      method,
      data,
      headers: { Origin: baseURL, 'X-Clinicos-CSRF': '1' },
    });
    expect(response.status(), method + ' ' + path).toBe(status);
    return response.json();
  };
  return {
    api,
    link: (view: string) => '/vet?' + new URLSearchParams({ org, branch, view }),
    org,
    branch,
  };
}

async function book(api: TestRoute, names: string[], type = 'initial', fee = 20000) {
  return (
    await api('/appointments', 'POST', {
      requestKey: uuid(),
      owner: { fullName: 'مالك الاصطناعي', phone: '07701350001' },
      items: names.map((animalName) => ({
        kind: 'new',
        animal: { animalName, species: 'cat' },
        details: { day: date(), time: null, doctorId: null, visitType: type, fee },
      })),
    })
  ).rows as { id: string; number: number }[];
}

async function animal(
  api: TestRoute,
  name: string,
  phone: string,
  species = 'cat',
  sex = 'unknown',
) {
  const row = await api('/records/animals', 'POST', {
    requestKey: uuid(),
    owner: { fullName: 'مالك ' + name, phone },
    animal: { animalName: name, species, sex },
  });
  return api('/records/animals/' + row.id);
}

async function bill(api: TestRoute, ownerId: string, lines: object[], farmId?: string) {
  const invoice = await api('/invoices', 'POST', {
    ownerId,
    farmId,
    day: date(),
    requestKey: uuid(),
    lines,
  });
  return api('/invoices/' + invoice.id, 'PATCH', {
    action: 'issue',
    version: 0,
    requestKey: uuid(),
  });
}

test('VetOS release 1 — arrival, diagnosis, result, prescription, dispense, payment and report', async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(95000);
  const { api, link } = await clinic(context, page, baseURL!);
  const [booking] = await book(api, ['قطة رحلة المعاينة']);
  await api('/appointments/' + booking.id, 'PATCH', { action: 'arrive', version: 0 });
  await api('/appointments/' + booking.id, 'PATCH', { action: 'call', version: 1 });
  const visit = await api('/appointments/' + booking.id + '/visit', 'POST', {});
  await api('/visits/' + visit.id, 'PATCH', {
    version: 0,
    requestKey: uuid(),
    answers: { vet_complaint: 'قياس اصطناعي', vet_weight: { value: 2, unit: 'kg' } },
  });
  await api('/exams', 'POST', { visitId: visit.id, requestKey: uuid(), tests: ['CBC'] });
  const [exam] = await api('/visits/' + visit.id + '/exams');
  await api('/exams/' + exam.id, 'PATCH', {
    action: 'receive',
    version: 0,
    requestKey: uuid(),
    result: { reportDay: date(), report: 'نتيجة اصطناعية', measurements: [], attachments: [] },
  });
  expect((await api('/exam-notices')).count).toBe(1);
  await api('/exams/' + exam.id, 'PATCH', { action: 'review', version: 1, requestKey: uuid() });
  const rx = '/visits/' + visit.id + '/prescription';
  await api(rx, 'PATCH', {
    version: 0,
    requestKey: uuid(),
    lines: [
      {
        drug: 'مستحضر اصطناعي',
        dose: '1',
        doseUnit: 'mL',
        route: 'اختبار',
        frequency: 'اختبار',
        duration: 'اختبار',
        quantity: '2',
        quantityUnit: 'mL',
      },
    ],
  });
  await api(rx + '/approve', 'POST', { version: 1, requestKey: uuid() });
  const prescription = await api(rx);
  const stock = await api('/stock/items', 'POST', {
    requestKey: uuid(),
    sku: 'MED-REL',
    name: 'مستحضر اصطناعي',
    category: 'medication',
    unit: 'mL',
  });
  await api('/stock/movements', 'POST', {
    requestKey: uuid(),
    itemId: stock.id,
    action: 'receive',
    lot: 'RX-X',
    quantity: '5',
    unitCostIqd: 600,
  });
  await api('/stock/movements', 'POST', {
    requestKey: uuid(),
    itemId: stock.id,
    action: 'dispense',
    quantity: '2',
    reason: 'صرف اصطناعي',
    prescription: { revisionId: prescription.revisions[0].id, line: 0 },
  });
  await api('/visits/' + visit.id + '/complete', 'POST', { version: 1, requestKey: uuid() });
  const invoice = await bill(api, visit.ownerId, [
    {
      label: 'كشف رحلة الاختبار',
      category: 'consultation',
      quantity: '1',
      unitPriceIqd: 20000,
      source: { kind: 'appointment', id: booking.id },
    },
  ]);
  await api('/cash-shifts', 'POST', { requestKey: uuid(), openingIqd: 0 });
  const paid = await api('/invoices/' + invoice.id, 'PATCH', {
    version: 1,
    requestKey: uuid(),
    action: 'pay',
    amountIqd: 20000,
    method: 'cash',
  });
  expect(paid.paidIqd).toBe(20000);
  await page.goto(link('accounts'));
  await page.getByRole('row').filter({ hasText: 'مالك الاصطناعي' }).getByRole('button').click();
  await expect(page.getByRole('button', { name: 'طباعة A4' })).toBeVisible();
  await page.goto(link('reports'));
  await expect(page.getByRole('cell', { name: 'المقبوض', exact: true })).toBeVisible();
});

test('VetOS release 2 — three simultaneous visits under one owner and a single invoice', async ({
  page,
  context,
  baseURL,
}) => {
  const { api, link } = await clinic(context, page, baseURL!);
  const bookings = await book(api, ['قطة أ', 'قطة ب', 'قطة ج']);
  const visits = await Promise.all(
    bookings.map(async (row) => {
      await api('/appointments/' + row.id, 'PATCH', { action: 'arrive', version: 0 });
      return api('/appointments/' + row.id + '/visit', 'POST', {});
    }),
  );
  expect(new Set(visits.map((row) => row.id)).size).toBe(3);
  await page.goto(link('work'));
  await expect(page.locator('.workbench-queue-row')).toHaveCount(3);
  for (const visit of visits)
    await api('/visits/' + visit.id + '/complete', 'POST', { requestKey: uuid(), version: 0 });
  const invoice = await bill(
    api,
    visits[0].ownerId,
    bookings.map((booking, index) => ({
      label: 'كشف اصطناعي ' + index,
      category: 'consultation',
      quantity: '1',
      unitPriceIqd: 20000,
      source: { kind: 'appointment', id: booking.id },
    })),
  );
  expect(invoice.totalIqd).toBe(60000);
  const lines = (await api('/invoices/' + invoice.id)).lines;
  expect(new Set(lines.map((line: { animalId: string }) => line.animalId)).size).toBe(3);
});

test('VetOS release 3 — vaccine lot, certificate and a reminder for each offset', async ({
  page,
  context,
  baseURL,
}) => {
  const { api } = await clinic(context, page, baseURL!);
  const pet = await animal(api, 'قطة اللقاح', '07701350003');
  const stock = await api('/stock/items', 'POST', {
    requestKey: uuid(),
    sku: 'VAC-REL',
    name: 'لقاح اصطناعي',
    category: 'vaccine',
    unit: 'mL',
  });
  await api('/stock/movements', 'POST', {
    requestKey: uuid(),
    itemId: stock.id,
    action: 'receive',
    lot: 'V-LOT',
    quantity: '5',
    unitCostIqd: 600,
  });
  const data = {
    requestKey: uuid(),
    animalId: pet.id,
    kind: 'vaccine',
    source: 'administered',
    day: date(),
    nextDay: addDays(date(), 30),
    product: 'لقاح اصطناعي',
    stockItemId: stock.id,
    lot: 'V-LOT',
    amount: '1',
    unit: 'mL',
    route: 'اختبار',
  };
  const given = await api('/prevention', 'POST', data);
  expect((await api('/prevention', 'POST', data)).id).toBe(given.id);
  const certificate = await api('/prevention/' + given.id + '/certificates', 'POST', {
    requestKey: uuid(),
  });
  await page.goto('/vet/certificates/' + certificate.verificationToken);
  await expect(page.getByText('شهادة سارية', { exact: true })).toBeVisible();
  const db = database();
  try {
    const next = await db.vetPreventionEvent.findFirstOrThrow({
      where: { supersedesId: given.id, source: 'scheduled' },
      include: { reminders: true },
    });
    expect(next.reminders.map((row) => row.offset).sort((a, b) => a - b)).toEqual([
      -7, -2, -1, 0, 1,
    ]);
  } finally {
    await db.$disconnect();
  }
});

test('VetOS release 4 — surgical consent, recovery, cage conflict, discharge and invoice', async ({
  page,
  context,
  baseURL,
}) => {
  test.setTimeout(95000);
  const { api } = await clinic(context, page, baseURL!);
  const first = await animal(api, 'قطة العمليات', '07701350004');
  const second = await animal(api, 'قطة حجز منافس', '07701350005');
  const propose = (animalId: string) =>
    api('/surgeries', 'POST', {
      requestKey: uuid(),
      animalId,
      operation: 'اختبار جراحة',
      room: 'A',
      startsAt: timestamp(20),
      minutes: 90,
      priority: 'routine',
      estimatedIqd: 10000,
      reason: 'إجراء اصطناعي',
    });
  const [surgery, conflict] = await Promise.all([propose(first.id), propose(second.id)]);
  const move = (id: string, version: number, data: object, status = 200) =>
    api('/surgeries/' + id, 'PATCH', { ...data, version, requestKey: uuid() }, status);
  await move(surgery.id, 0, { action: 'transition', status: 'scheduled' });
  await move(conflict.id, 0, { action: 'transition', status: 'scheduled' }, 409);
  await move(surgery.id, 1, { action: 'transition', status: 'preparation' });
  await move(surgery.id, 2, {
    action: 'consent',
    signer: 'اختبار',
    signedAt: timestamp(-1),
    risks: 'اصطناعي',
    alternatives: 'اصطناعي',
    estimatedIqd: 10000,
  });
  await move(surgery.id, 3, {
    action: 'assessment',
    history: 'اختبار',
    findings: 'اختبار',
    risks: 'اختبار',
    decision: 'اختبار',
  });
  await move(surgery.id, 4, { action: 'transition', status: 'ready' });
  await move(surgery.id, 5, {
    action: 'anesthesia',
    kind: 'اختبار',
    practitioner: 'اختبار',
    startsAt: timestamp(-8),
    plan: 'اصطناعي',
  });
  await move(surgery.id, 6, { action: 'transition', status: 'operating' });
  await move(surgery.id, 7, { action: 'observation', observedAt: timestamp(-5), oxygen: 98 });
  await move(surgery.id, 8, {
    action: 'report',
    start: timestamp(-8),
    end: timestamp(-2),
    preDiagnosis: 'اصطناعي',
    finalDiagnosis: 'اصطناعي',
    findings: 'اصطناعي',
    report: 'تقرير اصطناعي',
  });
  await move(surgery.id, 9, { action: 'transition', status: 'recovery' });
  await move(surgery.id, 10, {
    action: 'recovery',
    consciousness: 'اختبار',
    instructions: 'اختبار',
    disposition: 'admission',
  });
  await move(surgery.id, 11, { action: 'transition', status: 'completed' });
  const cage = await api('/cages', 'POST', {
    number: 'A',
    kind: 'اختبار',
    size: 'اختبار',
    location: 'اختبار',
    priceIqd: 12000,
  });
  const hold = (animalId: string, status = 201) =>
    api(
      '/admissions',
      'POST',
      {
        requestKey: uuid(),
        animalId,
        cageId: cage.id,
        startsAt: timestamp(-5),
        expectedEnd: timestamp(50),
        reason: 'اختبار',
      },
      status,
    );
  const admission = await hold(first.id);
  await hold(second.id, 409);
  await api('/admissions/' + admission.id, 'PATCH', {
    requestKey: uuid(),
    version: 0,
    action: 'admit',
  });
  await api('/admissions/' + admission.id, 'PATCH', {
    requestKey: uuid(),
    version: 1,
    action: 'discharge',
    report: 'خروج اصطناعي',
  });
  const invoice = await bill(api, first.owner.id, [
    {
      label: 'عملية اصطناعية',
      category: 'surgery',
      quantity: '1',
      unitPriceIqd: 10000,
      source: { kind: 'surgery', id: surgery.id },
    },
    {
      label: 'إقامة اصطناعية',
      category: 'admission',
      quantity: '1',
      unitPriceIqd: 12000,
      source: { kind: 'admission', id: admission.id },
    },
  ]);
  expect(invoice.totalIqd).toBe(22000);
});

test('VetOS release 5 — farm stock, group care, production, birth and field invoice', async ({
  page,
  context,
  baseURL,
}) => {
  const { api } = await clinic(context, page, baseURL!);
  const { settings } = await api('');
  await api('/settings', 'PATCH', { ...settings, farmsEnabled: true });
  const dam = await animal(api, 'نعجة الاختبار', '07701350006', 'sheep', 'female');
  const farm = await api('/farms', 'POST', {
    requestKey: uuid(),
    ownerId: dam.owner.id,
    number: 'F-REL',
    name: 'مزرعة الاختبار',
    manager: 'اصطناعي',
    address: 'اصطناعي',
  });
  const herd = await api('/herds', 'POST', {
    requestKey: uuid(),
    farmId: farm.id,
    code: 'H-REL',
    name: 'قطيع الاختبار',
    species: 'sheep',
    pen: 'اختبار',
    mode: 'counted',
  });
  await api('/herds/movements', 'POST', {
    requestKey: uuid(),
    farmId: farm.id,
    herdId: herd.id,
    day: date(),
    version: 0,
    action: 'purchase',
    count: 10,
    reason: 'اختبار',
  });
  const stock = await api('/stock/items', 'POST', {
    requestKey: uuid(),
    sku: 'G-REL',
    name: 'منتج جماعي',
    category: 'prevention',
    unit: 'mL',
  });
  await api('/stock/movements', 'POST', {
    requestKey: uuid(),
    itemId: stock.id,
    action: 'receive',
    lot: 'G-LOT',
    quantity: '20',
    unitCostIqd: 600,
  });
  await api('/farm-events', 'POST', {
    requestKey: uuid(),
    farmId: farm.id,
    herdId: herd.id,
    day: date(),
    action: 'group_care',
    targeted: 10,
    treated: 8,
    excluded: 2,
    product: 'منتج جماعي',
    lot: 'G-LOT',
    quantity: '8',
    unit: 'mL',
    stockItemId: stock.id,
  });
  const visit = await api('/farm-events', 'POST', {
    requestKey: uuid(),
    farmId: farm.id,
    herdId: herd.id,
    day: date(),
    action: 'visit',
    location: 'اصطناعي',
    reason: 'اصطناعي',
    examined: 10,
    procedures: 'اصطناعي',
    feeIqd: 30000,
    transportIqd: 5000,
  });
  await api('/farm-events', 'POST', {
    requestKey: uuid(),
    farmId: farm.id,
    herdId: herd.id,
    day: date(),
    action: 'production',
    metric: 'milk',
    value: '4',
    unit: 'L',
  });
  const pregnancy = await api('/reproduction', 'POST', {
    requestKey: uuid(),
    animalId: dam.id,
    day: date(),
    reference: 'مرجع اصطناعي',
    event: 'pregnancy',
  });
  await api('/reproduction/' + pregnancy.id, 'PATCH', {
    requestKey: uuid(),
    version: 0,
    day: date(),
    action: 'birth',
    method: 'اصطناعي',
    live: 2,
    dead: 1,
    motherStatus: 'اصطناعي',
    herdId: herd.id,
  });
  expect((await api('/farms/' + farm.id + '/herds')).rows[0].headcount).toBe(12);
  const invoice = await bill(
    api,
    dam.owner.id,
    [
      {
        label: 'ميدان',
        category: 'field',
        quantity: '1',
        unitPriceIqd: 30000,
        source: { kind: 'farm_visit', id: visit.id },
      },
      {
        label: 'نقل',
        category: 'transport',
        quantity: '1',
        unitPriceIqd: 5000,
        source: { kind: 'farm_transport', id: visit.id },
      },
    ],
    farm.id,
  );
  expect(invoice.totalIqd).toBe(35000);
});

test('VetOS release 6 — owner transfer keeps original debt visit and appointment and cancels reminders', async ({
  page,
  context,
  baseURL,
}) => {
  const { api } = await clinic(context, page, baseURL!);
  const [booking] = await book(api, ['قطة انتقال الملكية']);
  await api('/appointments/' + booking.id, 'PATCH', { version: 0, action: 'arrive' });
  const visit = await api('/appointments/' + booking.id + '/visit', 'POST', {});
  await api('/visits/' + visit.id + '/complete', 'POST', { requestKey: uuid(), version: 0 });
  const invoice = await bill(api, visit.ownerId, [
    {
      label: 'الدين السابق',
      category: 'consultation',
      quantity: '1',
      unitPriceIqd: 20000,
      source: { kind: 'appointment', id: booking.id },
    },
  ]);
  const plan = await api('/prevention', 'POST', {
    requestKey: uuid(),
    animalId: visit.animalId,
    kind: 'vaccine',
    source: 'scheduled',
    day: addDays(date(), 7),
    product: 'لقاح اصطناعي',
  });
  const next = await api('/records/owners', 'POST', {
    requestKey: uuid(),
    data: { fullName: 'مالك الاختبار الجديد', phone: '07701350007' },
  });
  const current = await api('/records/animals/' + visit.animalId);
  await api('/records/animals/' + visit.animalId + '/ownership', 'POST', {
    version: current.version,
    owner: next.id,
    transferDate: date(),
    reason: 'اختبار',
  });
  expect((await api('/visits/' + visit.id)).ownerId).toBe(visit.ownerId);
  expect((await api('/invoices/' + invoice.id)).ownerId).toBe(visit.ownerId);
  expect((await api('/appointments?entry=' + booking.id)).rows[0].ownerId).toBe(visit.ownerId);
  const db = database();
  try {
    expect(
      await db.vetPreventionReminder.count({
        where: { eventId: plan.id, status: 'pending_configuration' },
      }),
    ).toBe(0);
  } finally {
    await db.$disconnect();
  }
});
