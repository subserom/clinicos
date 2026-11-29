import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ReportSummary,
  ReportDaily,
  ReportTable,
  ReportFilters,
} from '../apps/web/app/clinic/reports/components';
import type { ClinicalReport } from '../packages/contracts/src/clinic-reports';
const report: ClinicalReport = {
  filters: { from: '2020-02-29', to: '2020-02-29', method: 'all' },
  currency: 'IQD',
  timezone: 'Asia/Baghdad',
  activity: null,
  financial: {
    received: 10000,
    paid: 2000,
    net: 8000,
    patientDebt: 5000,
    clinicDebt: 1000,
    unrecordedPaid: 2000,
    rows: [
      {
        id: 'synthetic',
        day: '2020-02-29',
        kind: 'receipt',
        method: 'cash',
        amount: 10000,
        label: '<script>synthetic</script>',
        referenceId: 'synthetic',
      },
    ],
  },
  daily: [{ day: '2020-02-29', visits: null, received: 10000, paid: 2000, net: 8000 }],
};
describe('report views preserve permission distinctions and metric meanings', () => {
  it('renders only authorized finance indicators and an appropriate cash chart', () => {
    const html = renderToStaticMarkup(createElement(ReportSummary, { report }));
    expect(html).toContain('مستقلة عن الفترة وطريقة الدفع');
    expect(html).not.toContain('مرضى جدد');
    expect(html).toContain('بدون طريقة مسجلة');
    const chart = renderToStaticMarkup(createElement(ReportDaily, { report }));
    expect(chart).toContain('المقبوض خلال الفترة');
    expect(chart).not.toContain('الزيارات المكتملة خلال الفترة');
  });
  it('escapes labels and displays missing timing as unavailable for clinical-only reports', () => {
    const html = renderToStaticMarkup(createElement(ReportTable, { report, kind: 'cashflow' }));
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    const clinical: ClinicalReport = {
      ...report,
      financial: null,
      activity: {
        completedVisits: 1,
        uniquePatients: 1,
        newPatients: 1,
        returningPatients: 0,
        returnVisits: 0,
        averageWaitMinutes: null,
        waitingSamples: 0,
        missingWaitTimes: 1,
        rows: [],
      },
    };
    const stats = renderToStaticMarkup(createElement(ReportSummary, { report: clinical }));
    expect(stats).toContain('غير متاح');
    expect(stats).not.toContain('المقبوض في الفترة');
    expect(stats).toContain('المريض يُحسب مرة واحدة');
  });
  it('states the date and payment-filter scope beside controls', () => {
    const html = renderToStaticMarkup(
      createElement(ReportFilters, { value: report.filters, onChange: () => {} }),
    );
    expect(html).toContain('بداية فترة التقرير');
    expect(html).toContain('نهاية فترة التقرير');
    expect(html).toContain('طريقة الدفع تخص التدفق النقدي فقط');
    expect(html).toContain('بتوقيت بغداد');
  });
});
