'use client';
import { useEffect, useState } from 'react';
import { Bell, Archive, CheckCheck, ArrowUpRight } from 'lucide-react';
import { type Actions, type Api, Panel, ErrorBox, useLoad, num, date } from './shared';
import type { NotificationList } from '../../../../packages/contracts/src/clinic-reports';
import OrderAdministration from './order-administration';
export function NotificationEntry({
  api,
  tick,
  open,
}: {
  api: Api;
  tick: number;
  open: () => void;
}) {
  const [readTick, setReadTick] = useState(0);
  useEffect(() => {
    const refresh = () => setReadTick((n) => n + 1);
    window.addEventListener('clinicos:notifications-read', refresh);
    return () => window.removeEventListener('clinicos:notifications-read', refresh);
  }, []);
  const { value } = useLoad<NotificationList>(
    api,
    'notifications?status=unread&limit=1',
    tick + readTick,
  );
  return (
    <NotificationBell
      onClick={open}
      label={'الإشعارات' + (value ? ' · ' + num(value.unread) + ' غير مقروء' : '')}
      unread={value?.unread}
    />
  );
}

export function NotificationBell({
  label,
  unread = 0,
  onClick,
}: {
  label: string;
  unread?: number;
  onClick?: () => void;
}) {
  const Trigger = onClick ? 'button' : 'summary';
  return (
    <Trigger
      className="icon-button clinic-notification-entry"
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      aria-label={label}
    >
      <Bell size={18} />
      {unread > 0 && (
        <span className="clinic-notification-count" aria-hidden="true">
          {num(unread)}
        </span>
      )}
    </Trigger>
  );
}
export default function NotificationsPanel(a: Actions) {
  const [status, setStatus] = useState('active'),
    [category, setCategory] = useState('all'),
    [page, setPage] = useState(1),
    [retry, setRetry] = useState(0),
    [administration, setAdministration] = useState('');
  const { value: data, error } = useLoad<NotificationList>(
    a.api,
    `notifications?status=${status}&category=${category}&page=${page}`,
    a.tick + retry,
  );
  return (
    <div className="clinic-report-screen">
      <Panel title="إشعاراتي">
        <p>
          الإشعارات داخل التطبيق. القراءة والأرشفة تخص حسابك، وتبقى بعد التحديث. كل تنبيه مرتبط بحدث
          واحد محفوظ.
        </p>
        <div className="clinic-filters">
          <label className="field">
            <span>حالة إشعاراتي</span>
            <select
              aria-label="حالة إشعاراتي"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
            >
              <option value="active">النشطة</option>
              <option value="unread">غير المقروءة</option>
              <option value="archived">المؤرشفة</option>
              <option value="all">الكل</option>
            </select>
          </label>
          <label className="field">
            <span>نوع الإشعار</span>
            <select
              aria-label="نوع الإشعار"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
            >
              <option value="all">كل الأنواع المسموحة</option>
              {a.can('clinical.manage') && <option value="clinical">وصول النتائج</option>}
              {a.can('queue.manage') && a.can('orders.dispatch') && (
                <option value="administrative">المتابعة الإدارية</option>
              )}
              {(a.can('queue.manage') || a.can('finance.manage')) && (
                <option value="operations">الانتظار والمستحقات</option>
              )}
            </select>
          </label>
          <button
            className="button secondary"
            disabled={a.busy}
            onClick={() =>
              void a.run(async () => {
                await a.api('notifications/refresh-alerts', {});
                setRetry((v) => v + 1);
              })
            }
          >
            تحديث الإشعارات
          </button>
        </div>
        <ErrorBox message={error} />
        {error && (
          <button className="button secondary" onClick={() => setRetry((v) => v + 1)}>
            إعادة تحميل الإشعارات
          </button>
        )}
        {!data && !error && <p role="status">جارٍ تحميل إشعاراتك المسموح بها…</p>}
        {data && (
          <p role="status">
            {num(data.unread)} غير مقروء · {num(data.total)} ضمن الفلتر
          </p>
        )}
      </Panel>
      {data?.rows.map((row) => (
        <section
          className="clinic-card clinic-notification"
          aria-label={'إشعار ' + row.id}
          key={row.id}
        >
          <div className="card-heading">
            <h2>
              {row.kind === 'clinical_result' && a.viewResultInWorkbench
                ? `نتيجة فحص جديدة — ${row.patientName}`
                : row.title}
            </h2>
            <span className="clinic-tag">
              {row.resolvedAt
                ? 'انتهى سبب التنبيه'
                : row.archivedAt
                  ? 'مؤرشف'
                  : row.readAt
                    ? 'مقروء'
                    : 'غير مقروء'}
            </span>
          </div>
          <p>{row.patientName}</p>
          <small>
            {date(row.createdAt)} ·{' '}
            {new Intl.DateTimeFormat('ar-IQ', {
              timeStyle: 'short',
              timeZone: 'Asia/Baghdad',
            }).format(new Date(row.createdAt))}
          </small>
          <p>
            {row.kind === 'clinical_result'
              ? 'أُضيف سجل نتيجة فعلي للزيارة. افتح الكشف لعرضها حسب صلاحياتك.'
              : row.kind === 'waiting'
                ? 'راجع جدول المراجعين. يختفي التنبيه من النشطة عندما يبدأ الكشف أو يزول سبب الانتظار.'
                : row.kind === 'receivable'
                  ? 'راجع حسابات العيادة. يختفي التنبيه من النشطة بعد تسديد المتبقي. لا يتضمن هذا التنبيه تفاصيل سريرية.'
                  : 'متابعة حالة الطلب وتوثيق الإرسال اليدوي فقط. تفاصيل الفحص والنتيجة خاصة بالطبيب.'}
          </p>
          <div className="clinic-actions">
            <button
              className="button primary"
              disabled={a.busy}
              onClick={() =>
                void a.run(async () => {
                  if (
                    row.kind === 'clinical_result' &&
                    a.viewResultInWorkbench &&
                    row.visitId &&
                    row.resultId
                  ) {
                    a.openVisit(row.visitId, { resultId: row.resultId, noticeId: row.id });
                    return;
                  }
                  await a.api(`notifications/${row.id}`, { read: true }, 'PATCH');
                  if (row.kind === 'clinical_result') a.openVisit(row.visitId!);
                  else if (row.kind === 'waiting') a.go('queue');
                  else if (row.kind === 'receivable') a.go('accounts');
                  else setAdministration(row.visitId!);
                })
              }
            >
              <ArrowUpRight size={16} />
              {row.kind === 'clinical_result'
                ? 'فتح الزيارة والنتيجة'
                : row.kind === 'waiting'
                  ? 'فتح جدول المراجعين'
                  : row.kind === 'receivable'
                    ? 'فتح الحسابات'
                    : 'فتح المتابعة الإدارية'}
            </button>
            {!(row.kind === 'clinical_result' && a.viewResultInWorkbench) && (
              <button
                className="button secondary"
                disabled={a.busy}
                onClick={() =>
                  void a.run(() => a.api(`notifications/${row.id}`, { read: !row.readAt }, 'PATCH'))
                }
              >
                <CheckCheck size={16} />
                {row.readAt ? 'تحديد كغير مقروء' : 'تحديد كمقروء'}
              </button>
            )}
            {(row.kind !== 'clinical_result' || !a.viewResultInWorkbench || row.readAt) && (
              <button
                className="button secondary"
                disabled={a.busy}
                onClick={() =>
                  void a.run(() =>
                    a.api(`notifications/${row.id}`, { archived: !row.archivedAt }, 'PATCH'),
                  )
                }
              >
                <Archive size={16} />
                {row.archivedAt ? 'إلغاء الأرشفة' : 'أرشفة الإشعار'}
              </button>
            )}
          </div>
        </section>
      ))}
      {data && !data.rows.length && (
        <Panel title="لا توجد إشعارات ضمن هذا الاختيار">
          <p>تظهر نتائج الفحوص بعد حفظ نتيجة فعلية، وتظهر متابعة الطلبات للمخولين فقط.</p>
        </Panel>
      )}
      {data && (
        <div className="pagination">
          <button disabled={page <= 1} onClick={() => setPage((v) => v - 1)}>
            السابق
          </button>
          <span>
            {num(page)} / {num(data.pages)}
          </span>
          <button disabled={page >= data.pages} onClick={() => setPage((v) => v + 1)}>
            التالي
          </button>
        </div>
      )}
      {administration && (
        <OrderAdministration
          api={a.api}
          visitId={administration}
          canDispatch={a.can('orders.dispatch')}
          close={() => setAdministration('')}
        />
      )}
    </div>
  );
}
