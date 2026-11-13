import { methods, type ClinicalReport } from '../../../packages/contracts/src/clinic-reports';
/** Quote boundaries and neutralize spreadsheet formulas, including leading whitespace/control prefixes. */
export function csvCell(value: string | number | null) {
  let text = value === null ? '' : String(value);
  if (
    typeof value === 'string' &&
    (/^[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]*[=+\-@]/u.test(
      text,
    ) ||
      /^[\t\r\n]/.test(text))
  )
    text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
export function reportCSV(report: ClinicalReport, kind: 'cashflow' | 'visits') {
  const header =
    kind === 'cashflow'
      ? [
          'التاريخ',
          'النوع',
          'البيان',
          'طريقة الدفع',
          'المقبوض د.ع',
          'المدفوع د.ع',
          'الصافي د.ع',
          'المرجع',
        ]
      : [
          'تاريخ إكمال الزيارة',
          'المريض',
          'معرّف المريض',
          'نوع الزيارة',
          'أول زيارة مرئية بالفرع',
          'الانتظار بالدقائق',
          'مرجع الزيارة',
        ];
  const rows: (string | number | null)[][] =
    kind === 'cashflow'
      ? (report.financial?.rows || []).map((r) => [
          r.day,
          r.kind === 'receipt' ? 'قبض' : 'دفع مصروف',
          r.label,
          methods[r.method],
          r.kind === 'receipt' ? r.amount : 0,
          r.kind === 'expense_payment' ? r.amount : 0,
          r.kind === 'receipt' ? r.amount : -r.amount,
          r.referenceId,
        ])
      : (report.activity?.rows || []).map((v) => [
          v.day,
          v.patientName,
          v.patientId,
          v.isFirstVisit ? 'أول زيارة' : 'زيارة عائدة',
          v.firstVisitDay,
          v.waitMinutes,
          v.id,
        ]);
  return (
    '\ufeff' + [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
  );
}
