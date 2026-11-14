import { methods, type ClinicalReport } from '../../../packages/contracts/src/clinic-reports';
import { csvCell } from '../../../packages/contracts/src/csv';
export { csvCell } from '../../../packages/contracts/src/csv';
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
          'الطبيب',
          'الخدمة',
          'نوع الحجز',
          'حالة الزيارة',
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
          v.doctorName || '',
          v.serviceName || '',
          v.visitType === 'follow_up' ? 'متابعة' : 'كشف أول',
          v.status === 'draft' ? 'مسودة' : v.status === 'cancelled' ? 'ملغاة' : 'مكتملة',
        ]);
  return (
    '\ufeff' + [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
  );
}
