'use client';
import { useMemo, useState } from 'react';
import { useLabOperations } from './lab-ops/use-operations';
import Appointments from './lab-ops/appointments';
import LabRequestDialog from './lab-ops/request-dialog';
import LabFiles from './lab-ops/files';
import { MedicalFormRenderer } from '../../clinic/forms/renderer';
import type { LabOperationsData } from '../../../../../packages/contracts/src/laboratory';
import { Plus, Printer, ClipboardList, CheckCheck, Clock3, CircleDot } from 'lucide-react';
import { labLabels, labSpecialties } from '../../../../../packages/contracts/src/platform';
import {
  labFields,
  labStates,
  type SpecialistData,
  type SpecialistRequest,
  type SpecialistInvoice,
} from '../../../../../packages/contracts/src/specialist';
import { baghdadDay } from '../../../../../packages/config/src/clinic-time';
import {
  api,
  PrintDocument,
  money,
  date,
  number,
  Stats,
  Empty,
  SearchBox,
  EntryDialog,
  InvoiceList,
  receiptFields,
  ExportButton,
} from './shared';
type Props = {
  data: SpecialistData;
  view: string;
  base: string;
  specialty: (typeof labSpecialties)[number];
  refresh: () => Promise<void>;
  can: (p: string) => boolean;
  go: (v: string) => void;
  specialtyLink: (v: string) => string;
};
const stageLabels: Record<string, Record<string, string>> = {
  dental: {
    registered: 'مستلم',
    in_progress: 'قيد التصنيع',
    review: 'فحص الجودة والتجربة',
    approved: 'جاهز للتسليم',
    delivered: 'تم التسليم',
  },
  optics: {
    registered: 'طلب جديد',
    in_progress: 'قيد التجهيز',
    review: 'مراجعة التجهيز',
    approved: 'جاهز للتسليم',
    delivered: 'تم التسليم',
  },
};
export default function Laboratory({
  data,
  view,
  base,
  specialty,
  refresh,
  can,
  go,
  specialtyLink,
}: Props) {
  const [search, setSearch] = useState(''),
    [status, setStatus] = useState('all'),
    [modal, setModal] = useState(''),
    [actionBusy, setActionBusy] = useState(false),
    [actionError, setActionError] = useState(''),
    [receipt, setReceipt] = useState<SpecialistInvoice | null>(null),
    [selected, setSelected] = useState<string | null>(null),
    [booking, setBooking] = useState<LabOperationsData['appointments'][number]>();
  const ops = useLabOperations(
    base,
    specialty,
    data,
    ['lab.requests', 'lab.results', 'lab.approve'].some(can),
  );
  const today = baghdadDay(),
    requests = data.requests;
  const filter = useMemo(() => {
    const query = search.toLowerCase();
    return requests.filter(
      (r) =>
        (status === 'all' || r.status === status) &&
        (!query || (r.reference + ' ' + r.service + ' ' + r.id).toLowerCase().includes(query)),
    );
  }, [requests, search, status]);
  const requestsToday = useMemo(
    () =>
      view === 'overview'
        ? requests.filter((r) => baghdadDay(new Date(r.createdAt)) === today).length
        : 0,
    [view, requests, today],
  );
  const current = requests.find((r) => r.id === selected),
    state = (s: string) => stageLabels[specialty]?.[s] || labStates[s],
    canResults = can('lab.results') || can('lab.approve');
  const url = (path: string) => base + path + '?specialty=' + specialty;
  const close = () => {
    setModal('');
    setReceipt(null);
    setBooking(undefined);
  };
  const done = async () => {
    await refresh();
    close();
  };
  const list = (rows: SpecialistRequest[]) =>
    !rows.length ? (
      <Empty>لا يوجد طلبات مطابقة ضمن هذا الاختصاص.</Empty>
    ) : (
      <div className="special-table-wrap">
        <table className="ui-table">
          <thead>
            <tr>
              <th>الطلب</th>
              <th>المراجع</th>
              <th>الخدمة</th>
              <th>الحالة</th>
              <th>التاريخ</th>
              <th>الإجراءات</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td dir="ltr">{r.id.slice(0, 8)}</td>
                <td>{r.reference}</td>
                <td>{r.service}</td>
                <td>
                  <span
                    className={
                      'special-badge lab-status ' +
                      (['registered', 'review'].includes(r.status) ? 'warn' : '')
                    }
                  >
                    {r.status === 'approved' || r.status === 'delivered' ? (
                      <CheckCheck size={15} aria-hidden="true" />
                    ) : r.status === 'registered' || r.status === 'in_progress' ? (
                      <Clock3 size={15} aria-hidden="true" />
                    ) : (
                      <CircleDot size={15} aria-hidden="true" />
                    )}
                    {state(r.status)}
                  </span>
                </td>
                <td>{date(r.createdAt)}</td>
                <td>
                  {canResults ? (
                    <button
                      className="ui-button secondary"
                      onClick={() => {
                        setSelected(r.id);
                        go('specialty');
                      }}
                    >
                      فتح الطلب
                    </button>
                  ) : r.status === 'approved' && can('lab.requests') ? (
                    <button
                      className="ui-button secondary"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true);
                        setActionError('');
                        try {
                          await api(
                            url('/requests/' + r.id),
                            { version: r.version, status: 'delivered', details: {} },
                            'PATCH',
                          );
                          await refresh();
                        } catch (e) {
                          setActionError((e as Error).message);
                        } finally {
                          setActionBusy(false);
                        }
                      }}
                    >
                      تسجيل التسليم
                    </button>
                  ) : (
                    <span>حسب صلاحياتك</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return (
    <>
      {actionError && (
        <p className="ui-error" role="alert">
          {actionError}
        </p>
      )}
      {ops.error && (
        <p className="ui-error" role="alert">
          {ops.error}
          <button
            className="ui-button secondary"
            onClick={() => {
              void ops.reload().catch(() => {});
            }}
          >
            إعادة جلب بيانات الاختصاص
          </button>
        </p>
      )}
      {ops.message && <p role="status">{ops.message}</p>}
      {view === 'appointments' && can('lab.requests') && (
        <Appointments
          ops={ops}
          onRegister={(a) => {
            setBooking(a);
            setModal('request');
          }}
        />
      )}
      {view === 'overview' && (
        <>
          <div className="special-toolbar">
            <p>ملخص عمل {labLabels[specialty]}</p>
            {can('lab.requests') && (
              <button className="ui-button" onClick={() => setModal('request')}>
                <Plus size={18} />
                طلب جديد
              </button>
            )}
          </div>
          <div className="special-specialties">
            {data.specialties.map((s) => (
              <a
                className={'ui-card ' + (s === specialty ? 'selected' : '')}
                href={specialtyLink(s)}
                key={s}
              >
                <ClipboardList size={24} />
                <b>{labLabels[s as keyof typeof labLabels]}</b>
                <span>{s === specialty ? 'الاختصاص الحالي' : 'فتح مساحة الاختصاص'}</span>
              </a>
            ))}
          </div>
          <Stats
            items={[
              {
                label: 'طلبات اليوم',
                value: requestsToday,
              },
              {
                label: 'قيد الإجراء',
                tone: 'blue',
                value: requests.filter((r) => ['registered', 'in_progress'].includes(r.status))
                  .length,
              },
              {
                label: 'بانتظار الاعتماد',
                value: requests.filter((r) => r.status === 'review').length,
                warning: true,
              },
              {
                label: 'المقبوض اليوم',
                tone: 'green',
                value: money(
                  data.invoices
                    .flatMap((i) => i.receipts)
                    .filter((r) => r.day === today)
                    .reduce((v, r) => v + r.amount, 0),
                ),
              },
            ]}
          />
          <section className="ui-card">
            <h2>متابعة الطلبات</h2>
            {list(requests.slice(0, 8))}
          </section>
        </>
      )}
      {view === 'requests' && (
        <>
          <div className="special-toolbar">
            <SearchBox
              value={search}
              onChange={setSearch}
              label="ابحث برمز المراجع أو الخدمة أو الطلب"
            />
            <label className="field">
              حالة الطلب
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="all">كل الحالات</option>
                {Object.keys(labStates).map((s) => (
                  <option value={s} key={s}>
                    {state(s)}
                  </option>
                ))}
              </select>
            </label>
            {can('lab.requests') && (
              <button className="ui-button" onClick={() => setModal('request')}>
                <Plus size={18} />
                تسجيل طلب جديد
              </button>
            )}
          </div>
          <section className="ui-card">{list(filter)}</section>
        </>
      )}
      {view === 'specialty' && (
        <>
          <p className="special-notice">
            {specialty === 'pathology'
              ? 'استلام العينات وإدخال النتائج ومراجعتها قبل اعتماد التقرير.'
              : specialty === 'radiology'
                ? 'قائمة الفحوصات وصياغة التقارير واعتمادها؛ ملفات الطلب خاصة بالمختص المخوّل. تكامل أجهزة التصوير مؤجل.'
                : specialty === 'dental'
                  ? 'متابعة التصنيع والتجربة وفحص الجودة حتى التسليم.'
                  : 'تسجيل القياسات من الوصفة المعتمدة ومتابعة تجهيز النظارات وتسليمها.'}
          </p>
          {!canResults ? (
            <Empty>مساحة العمل التخصصية تحتاج صلاحية إدخال النتائج أو اعتمادها.</Empty>
          ) : (
            <>
              {(specialty === 'dental' || specialty === 'optics') && !current ? (
                <div className="special-board">
                  {Object.keys(labStates).map((s) => (
                    <section className="ui-card" key={s}>
                      <h2>
                        {state(s)}{' '}
                        <small>{number(requests.filter((r) => r.status === s).length)}</small>
                      </h2>
                      {requests
                        .filter((r) => r.status === s)
                        .map((r) => (
                          <button
                            className="special-job"
                            key={r.id}
                            onClick={() => setSelected(r.id)}
                          >
                            <b>{r.reference}</b>
                            <span>{r.service}</span>
                            <small>{date(r.createdAt)}</small>
                          </button>
                        ))}
                    </section>
                  ))}
                </div>
              ) : null}
              <div className="special-workbench">
                <aside className="ui-card">
                  <h2>قائمة العمل</h2>
                  <SearchBox value={search} onChange={setSearch} />
                  {filter.length ? (
                    filter.map((r) => (
                      <button
                        className={'special-job ' + (selected === r.id ? 'selected' : '')}
                        key={r.id}
                        onClick={() => setSelected(r.id)}
                      >
                        <b>{r.reference}</b>
                        <span>{r.service}</span>
                        <small>{state(r.status)}</small>
                      </button>
                    ))
                  ) : (
                    <Empty />
                  )}
                </aside>
                <section className="ui-card">
                  {current ? (
                    <ResultEditor
                      base={base}
                      organizationName={data.organization.name}
                      key={current.id + '-' + current.version}
                      request={current}
                      specialty={specialty}
                      url={url('/requests/' + current.id)}
                      refresh={refresh}
                      can={can}
                      state={state}
                    />
                  ) : (
                    <Empty>اختار طلباً من قائمة العمل حتى تفتح تفاصيله.</Empty>
                  )}
                </section>
              </div>
            </>
          )}
        </>
      )}
      {view === 'results' && (
        <section className="ui-card">
          <h2>النتائج والتقارير</h2>
          <p className="special-help">
            التقرير يبقى مسودة لحين الاعتماد. النسخة المعتمدة تُطبع من تفاصيل الطلب.
          </p>
          {canResults ? (
            list(requests.filter((r) => ['review', 'approved', 'delivered'].includes(r.status)))
          ) : (
            <Empty>ما عندك صلاحية عرض النتائج الطبية.</Empty>
          )}
        </section>
      )}
      {view === 'accounts' && (
        <>
          <div className="special-toolbar">
            <p>فواتير ودفعات الاختصاص الحالي فقط</p>
            <ExportButton rows={data.invoices} />
          </div>
          <Stats
            items={[
              {
                label: 'قيمة الفواتير',
                value: money(data.invoices.reduce((v, i) => v + i.total, 0)),
              },
              {
                label: 'المقبوض',
                tone: 'green',
                value: money(
                  data.invoices.flatMap((i) => i.receipts).reduce((v, r) => v + r.amount, 0),
                ),
              },
              {
                label: 'المتبقي',
                tone: 'orange',
                value: money(
                  data.invoices.reduce(
                    (v, i) => v + i.total - i.receipts.reduce((s, r) => s + r.amount, 0),
                    0,
                  ),
                ),
              },
            ]}
          />
          <section className="ui-card">
            <InvoiceList
              invoices={data.invoices}
              onReceipt={
                can('lab.requests')
                  ? (i) => {
                      setReceipt(i);
                      setModal('receipt');
                    }
                  : undefined
              }
            />
          </section>
        </>
      )}
      {modal === 'request' && (
        <LabRequestDialog
          base={base}
          specialty={specialty}
          ops={ops.data}
          booking={booking}
          onClose={close}
          onDone={async () => {
            await done();
            await ops.reload();
            go('requests');
          }}
        />
      )}
      {modal === 'receipt' && receipt && (
        <EntryDialog
          title="تسجيل دفعة"
          fields={receiptFields(receipt)}
          onClose={close}
          onSave={async (d, requestKey) => {
            await api(url('/invoices/' + receipt.id + '/receipts'), {
              amount: Number(d.amount),
              day: d.day,
              method: d.method,
              requestKey,
            });
            await done();
          }}
        />
      )}
    </>
  );
}
function ResultEditor({
  base,
  organizationName,
  request: r,
  specialty,
  url,
  refresh,
  can,
  state,
}: {
  base: string;
  organizationName: string;
  request: SpecialistRequest;
  specialty: (typeof labSpecialties)[number];
  url: string;
  refresh: () => Promise<void>;
  can: (p: string) => boolean;
  state: (s: string) => string;
}) {
  const [details, setDetails] = useState(r.details),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [values, setValues] = useState<Record<string, unknown>>(r.resultValues || {});
  const locked = ['review', 'approved', 'delivered'].includes(r.status) || !can('lab.results');
  const save = async (status: string) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await api(
        url,
        { version: r.version, status, details, ...(r.templateSnapshot ? { values } : {}) },
        'PATCH',
      );
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="special-result">
      {['approved', 'delivered'].includes(r.status) && (
        <PrintDocument>
          <h1>{organizationName}</h1>
          <h2>{r.service}</h2>
          <p>
            {r.reference} · {labLabels[specialty]}
          </p>
          <p>رقم الطلب: {r.id}</p>
          {labFields[specialty]
            .filter((f) => !r.templateSnapshot || r.details[f.key])
            .map((f) => (
              <section key={f.key}>
                <h2>{f.label}</h2>
                <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {r.details[f.key] || '—'}
                </p>
              </section>
            ))}
          {r.templateSnapshot && (
            <section>
              <p>
                القالب: {r.templateSnapshot.code} · إصدار {r.templateSnapshot.number}
              </p>
              {r.templateSnapshot.definition.fields.map((f) => (
                <section key={f.id}>
                  <h3>{f.label}</h3>
                  <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    {f.type === 'note' ? f.text : formatLabValue(r.resultValues?.[f.id])}
                  </p>
                  {f.description && <small>{f.description}</small>}
                </section>
              ))}
            </section>
          )}
          <p>معتمد: {r.approvedAt ? date(r.approvedAt) : '—'}</p>
        </PrintDocument>
      )}
      <div className="special-toolbar">
        <div>
          <h2>{r.service}</h2>
          <p>
            {r.reference} · {labLabels[specialty]}
          </p>
        </div>
        <span className="special-badge">{state(r.status)}</span>
      </div>
      <p className="special-help">
        {specialty === 'pathology'
          ? 'أدخل النتائج بوحداتها ومجالاتها المرجعية المعتمدة بالمختبر؛ النظام لا يولّد قيماً أو تفسيراً طبياً.'
          : specialty === 'optics'
            ? 'القياسات تُنقل من الوصفة المعتمدة ولا يولّد النظام وصفات تلقائياً.'
            : 'البيانات تُدخل من المختص المخوّل وتُراجع قبل الاعتماد.'}
      </p>
      {!r.templateSnapshot && (
        <div className="ui-form">
          {labFields[specialty].map((f) => (
            <label key={f.key}>
              {f.label}
              <textarea
                dir="auto"
                aria-label={f.label}
                rows={1}
                value={details[f.key] || ''}
                disabled={locked || busy}
                maxLength={5000}
                onChange={(e) => setDetails((v) => ({ ...v, [f.key]: e.target.value }))}
              />
            </label>
          ))}
        </div>
      )}
      {r.templateSnapshot && (
        <>
          <p>نموذج الخدمة المحفوظ — إصدار {r.templateSnapshot.number}</p>
          <MedicalFormRenderer
            definition={r.templateSnapshot.definition}
            values={values}
            onChange={setValues}
            disabled={locked || busy}
          />
        </>
      )}
      <LabFiles
        key={r.id + ':' + r.version}
        base={base}
        specialty={specialty}
        requestId={r.id}
        editable={!locked}
      />
      {error && (
        <p className="ui-error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        {can('lab.results') && ['registered', 'in_progress'].includes(r.status) && (
          <>
            <button className="ui-button secondary" disabled={busy} onClick={() => save(r.status)}>
              حفظ المسودة
            </button>
            <button
              className="ui-button"
              disabled={busy}
              onClick={() => save(r.status === 'registered' ? 'in_progress' : 'review')}
            >
              {r.status === 'registered' ? 'بدء الإجراء' : 'إرسال للاعتماد'}
            </button>
          </>
        )}
        {r.status === 'review' && (
          <>
            {can('lab.results') && (
              <button
                className="ui-button secondary"
                disabled={busy}
                onClick={() => save('in_progress')}
              >
                إعادة للتعديل
              </button>
            )}
            {can('lab.approve') && (
              <button className="ui-button" disabled={busy} onClick={() => save('approved')}>
                <CheckCheck size={19} />
                اعتماد التقرير
              </button>
            )}
          </>
        )}
        {r.status === 'approved' && can('lab.requests') && (
          <button className="ui-button" disabled={busy} onClick={() => save('delivered')}>
            تسجيل التسليم
          </button>
        )}
        {['approved', 'delivered'].includes(r.status) && (
          <button className="ui-button secondary" onClick={() => window.print()}>
            <Printer size={18} />
            طباعة التقرير المعتمد
          </button>
        )}
      </div>
      {r.approvedAt ? (
        <p>تم الاعتماد: {date(r.approvedAt)}</p>
      ) : (
        <p className="special-notice">غير معتمد — لا يُسلّم التقرير قبل الاعتماد.</p>
      )}
    </div>
  );
}

function formatLabValue(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'object' && v && 'value' in v)
    return String(v.value ?? '—') + ' ' + String('unit' in v ? v.unit : '');
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}
