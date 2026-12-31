'use client';
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCheck,
  CircleCheck,
  ClipboardCheck,
  FolderOpen,
  History,
  Layers,
  Plus,
  Save,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  inventoryCountLimit,
  type PharmacyDraft,
} from '../../../../../../packages/contracts/src/pharmacy-operations';
import type { OpsProps } from './context';
import { api, date, Empty, number, SearchBox } from '../shared';
import { MetricCards } from './controls';
import { InventoryActions } from './inventory-actions';
import { PharmacyPagination } from './pagination';

type CountLine = { batchId: string; expected: number; counted: number };
type CountInput = Omit<CountLine, 'counted'> & { counted: number | null };
type CountPayload = { reason: string; lines: CountInput[]; full?: boolean };
type Draft = PharmacyDraft<CountPayload>;
type Summary = { id: string; createdAt?: string; updatedAt?: string; reason: string };
const pageSize = 10;
function delta(line: CountInput) {
  if (line.counted === null) return '—';
  const value = line.counted - line.expected;
  if (!value) return <span className="special-badge">مطابق</span>;
  return (
    <bdi className={value > 0 ? 'inv-positive' : 'inv-warn'}>
      {value > 0 ? '+' : ''}
      {number(value)}
    </bdi>
  );
}
export default function StockCount({ a, base }: { a: OpsProps; base: string }) {
  const batches = useMemo(
    () =>
      a.data.products.flatMap((p) =>
        p.batches.map((b) => ({
          ...b,
          name: p.name,
          unit: p.unit,
          scientificName: p.scientificName,
          barcode: p.barcode,
        })),
      ),
    [a.data.products],
  );
  const byId = useMemo(() => new Map(batches.map((b) => [b.id, b])), [batches]);
  const [lines, setLines] = useState<CountInput[]>([]);
  const [full, setFull] = useState(false);
  const [page, go] = useState(0);
  const [batchId, selectBatch] = useState('');
  const [search, setSearch] = useState('');
  const [reason, setReason] = useState('');
  const [draft, setDraft] = useState<{ id: string; version?: number }>();
  const [panel, setPanel] = useState<'new' | 'drafts' | 'history' | ''>('');
  const [available, setAvailable] = useState<Summary[]>([]);
  const [history, setHistory] = useState<CountLine[]>([]);
  const [historyPage, setHistoryPage] = useState(0);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const drafts = base + '/operations/drafts/count';
  const records = base + '/operations/counts';
  const listing = panel === 'drafts' ? drafts : panel === 'history' ? records : '';
  useEffect(() => {
    if (!listing) return;
    const controller = new AbortController();
    setAvailable([]);
    setHistory([]);
    setError('');
    setLoading(true);
    api(listing + '?summary=1', undefined, 'GET', controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) setAvailable(rows);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [listing]);
  const included = useMemo(() => new Set(lines.map((l) => l.batchId)), [lines]);
  const counted = lines.filter(
    (l): l is CountLine =>
      l.counted !== null && Number.isInteger(l.counted) && l.counted >= 0 && l.counted <= 1e9,
  );
  const different = counted.filter((l) => l.counted !== l.expected);
  const total = different.reduce((sum, l) => sum + l.counted - l.expected, 0);
  const complete = lines.length > 0 && counted.length === lines.length;
  const stale = lines.some((l) => byId.get(l.batchId)?.quantity !== l.expected);
  const missing = full && included.size !== byId.size;
  const ready =
    lines.length > 0 &&
    reason.trim().length >= 3 &&
    lines.every(
      (l) =>
        l.counted === null || (Number.isInteger(l.counted) && l.counted >= 0 && l.counted <= 1e9),
    );
  const query = search.trim().toLowerCase();
  const matches = (b: (typeof batches)[number]) =>
    !query ||
    [b.name, b.scientificName, b.batch, b.barcode].join(' ').toLowerCase().includes(query);
  const choices = full ? [] : batches.filter((b) => !included.has(b.id) && matches(b));
  const selected = byId.get(batchId);
  const shown = query
    ? lines.filter((l) => {
        const b = byId.get(l.batchId);
        return b && matches(b);
      })
    : lines;
  const current = Math.min(page, Math.max(0, Math.ceil(shown.length / pageSize) - 1));
  const update = (id: string, values: Partial<Pick<CountInput, 'expected' | 'counted'>>) => {
    setNotice('');
    setLines((old) => old.map((l) => (l.batchId === id ? { ...l, ...values } : l)));
  };
  const load = (payload?: CountPayload, ref?: Draft) => {
    setPanel('');
    setFull(!!payload?.full);
    setLines(payload?.lines ?? []);
    setReason(payload?.reason || '');
    setDraft(ref ? { id: ref.id, version: ref.version } : undefined);
    setNotice('');
    setError('');
    selectBatch('');
    setSearch('');
    go(0);
  };
  const canReplace = () =>
    !lines.length || window.confirm('إغلاق الجرد الحالي؟ ستفقد التعديلات غير المحفوظة.');
  const starter = () =>
    batches.map((b) => ({ batchId: b.id, expected: b.quantity, counted: null }));
  const open = async (id: string) => {
    if (!id) {
      setHistory([]);
      return;
    }
    if (panel === 'drafts' && !canReplace()) return;
    setError('');
    setSaving(true);
    try {
      const [record] = await api(listing + '?id=' + encodeURIComponent(id));
      if (!record) throw Error('لم يعد السجل متاحاً. أعد فتح القائمة.');
      if (panel === 'drafts') load(record.payload, record);
      else {
        setHistory(record.lines);
        setHistoryPage(0);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const save = async () => {
    if (!ready || saving) return;
    setSaving(true);
    setError('');
    setNotice('');
    const ref = draft ?? { id: crypto.randomUUID() };
    setDraft(ref);
    try {
      const saved: Draft = await api(drafts, { ...ref, payload: { reason, lines, full } });
      setDraft({ id: saved.id, version: saved.version });
      setPanel('');
      setNotice('تم حفظ مسودة الجرد.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  const approve = async () => {
    const zeroes = counted.filter((line) => line.counted === 0 && line.expected > 0);
    const prompt = zeroes.length
      ? 'سيصبح رصيد ' + number(zeroes.length) + ' من التشغيلات صفرًا. هل تعتمد التسوية؟'
      : 'اعتماد الجرد وتسجيل فروقات المخزون؟';
    if (!ready || !complete || stale || missing || saving || !window.confirm(prompt)) return;
    const ref = draft?.version !== undefined ? draft : undefined;
    if (await a.run('counts', { reason, lines: counted, full, draft: ref })) load();
  };
  return (
    <div className="inv-area">
      <InventoryActions>
        <button
          type="button"
          disabled={saving}
          aria-expanded={panel === 'history'}
          className="ui-button secondary"
          onClick={() => setPanel(panel === 'history' ? '' : 'history')}
        >
          <History size={16} />
          سجل الجرد
        </button>
        <button
          type="button"
          disabled={saving}
          aria-expanded={panel === 'drafts'}
          className="ui-button secondary"
          onClick={() => setPanel(panel === 'drafts' ? '' : 'drafts')}
        >
          <FolderOpen size={16} />
          المسودات
        </button>
        <button
          type="button"
          disabled={saving}
          aria-expanded={panel === 'new'}
          className="ui-button"
          onClick={() => setPanel(panel === 'new' ? '' : 'new')}
        >
          <Plus size={16} />
          جرد جديد
        </button>
      </InventoryActions>
      {panel && (
        <section className="ui-card inv-panel inv-archive">
          <div className="inv-row">
            <h3>
              {panel === 'new'
                ? 'اختر نطاق الجرد'
                : panel === 'drafts'
                  ? 'المسودات المحفوظة'
                  : 'سجل الجرد المعتمد'}
            </h3>
            <button
              className="icon-button"
              disabled={saving}
              type="button"
              aria-label="إغلاق"
              onClick={() => setPanel('')}
            >
              <X size={18} />
            </button>
          </div>
          {panel === 'new' ? (
            <>
              <div className="actions">
                <button
                  type="button"
                  className="ui-button"
                  disabled={!batches.length || batches.length > inventoryCountLimit}
                  onClick={() => {
                    if (canReplace()) load({ reason: '', full: true, lines: starter() });
                  }}
                >
                  جرد شامل · {number(batches.length)} تشغيلة
                </button>
                <button
                  type="button"
                  className="ui-button secondary"
                  onClick={() => {
                    if (canReplace()) load();
                  }}
                >
                  جرد جزئي
                </button>
              </div>
              {batches.length > inventoryCountLimit && (
                <p>
                  الحد الأقصى للجرد الواحد {number(inventoryCountLimit)} تشغيلة. قسّم الجرد إلى
                  أجزاء.
                </p>
              )}
            </>
          ) : loading ? (
            <p role="status">جارٍ التحميل…</p>
          ) : !available.length ? (
            <p>لا توجد سجلات بعد.</p>
          ) : (
            <>
              <select
                key={panel}
                aria-label={panel === 'drafts' ? 'مسودات الجرد' : 'سجل الجرد المعتمد'}
                disabled={saving}
                onChange={(e) => void open(e.target.value)}
                defaultValue=""
              >
                <option value="">اختر سجلاً</option>
                {available.map((row) => (
                  <option key={row.id} value={row.id}>
                    {date(row.createdAt || row.updatedAt!)} · {row.reason}
                  </option>
                ))}
              </select>
              {panel === 'history' && history.length > 0 && (
                <>
                  <ul>
                    {history
                      .slice(historyPage * pageSize, (historyPage + 1) * pageSize)
                      .map((l) => {
                        const lot = byId.get(l.batchId);
                        return (
                          <li key={l.batchId}>
                            {lot?.name || 'تشغيلة تاريخية'} · <bdi>{lot?.batch}</bdi> · الرصيد{' '}
                            {number(l.expected)} · الفعلي {number(l.counted)} · الفرق {delta(l)}
                          </li>
                        );
                      })}
                  </ul>
                  <PharmacyPagination
                    page={historyPage}
                    pageSize={pageSize}
                    total={history.length}
                    onChange={setHistoryPage}
                  />
                </>
              )}
            </>
          )}
        </section>
      )}
      <MetricCards
        items={[
          { label: 'التشغيلات المشمولة', value: number(lines.length), icon: Layers, tone: 'teal' },
          {
            label: 'أرصدة مطابقة',
            value: number(counted.length - different.length),
            icon: CircleCheck,
            tone: 'green',
          },
          {
            label: 'أرصدة مختلفة',
            value: number(different.length),
            icon: ArrowLeftRight,
            tone: 'gold',
          },
          {
            label: 'صافي الفرق',
            value: (
              <bdi>
                {total > 0 ? '+' : ''}
                {number(total)}
              </bdi>
            ),
            icon: total < 0 ? TrendingDown : TrendingUp,
            tone: total < 0 ? 'red' : 'blue',
          },
        ]}
      />
      <fieldset className="pharmacy-split inv-split inv-wide inv-count-fieldset" disabled={saving}>
        <section className="ui-card inv-panel">
          <div className="inv-row inv-count-row inv-toolbar">
            <SearchBox
              label="ابحث باسم الصنف أو رقم التشغيلة"
              value={search}
              onChange={(v) => {
                setSearch(v);
                go(0);
                selectBatch('');
              }}
            />
            {!full && (
              <>
                <select
                  value={batchId}
                  aria-label="تشغيلة الجرد"
                  onChange={(e) => selectBatch(e.target.value)}
                >
                  <option value="">اختر تشغيلة</option>
                  {choices.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} — {b.batch}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="ui-button secondary"
                  disabled={
                    !selected || included.has(batchId) || lines.length >= inventoryCountLimit
                  }
                  onClick={() => {
                    if (!selected) return;
                    setLines([...lines, { batchId, expected: selected.quantity, counted: null }]);
                    go(Math.floor(lines.length / pageSize));
                    selectBatch('');
                    setNotice('');
                    setSearch('');
                  }}
                >
                  <Plus size={16} />
                  إضافة تشغيلة للجرد
                </button>
              </>
            )}
          </div>
          {!shown.length ? (
            <Empty>
              {lines.length
                ? 'لا توجد تشغيلات مطابقة.'
                : 'أضف تشغيلات للجرد الجزئي أو ابدأ جرداً شاملاً من «جرد جديد».'}
            </Empty>
          ) : (
            <>
              <div className="special-table-wrap">
                <table className="ui-table inv-count">
                  <thead>
                    <tr>
                      <th>الصنف</th>
                      <th>التشغيلة</th>
                      <th>رصيد النظام</th>
                      <th>الكمية الفعلية</th>
                      <th>الفرق</th>
                      <th>إزالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.slice(current * pageSize, (current + 1) * pageSize).map((line) => {
                      const lot = byId.get(line.batchId);
                      return (
                        <tr key={line.batchId}>
                          <td>
                            <strong>{lot?.name || 'تشغيلة غير متاحة'}</strong>
                            <small>{lot?.scientificName}</small>
                          </td>
                          <td>
                            <bdi>{lot?.batch}</bdi>
                          </td>
                          <td>
                            {number(line.expected)} {lot?.unit}
                            {lot && line.expected !== lot.quantity && (
                              <button
                                type="button"
                                className="text-button"
                                onClick={() =>
                                  update(line.batchId, { expected: lot.quantity, counted: null })
                                }
                              >
                                مراجعة الرصيد الحالي {number(lot.quantity)} وإعادة العدّ
                              </button>
                            )}
                          </td>
                          <td>
                            <input
                              aria-label={'الكمية الفعلية بالجرد ' + (lot?.batch || '')}
                              type="number"
                              min={0}
                              max={1e9}
                              step={1}
                              value={line.counted ?? ''}
                              placeholder="لم يُعدّ"
                              onChange={(e) =>
                                update(line.batchId, {
                                  counted: e.target.value === '' ? null : e.target.valueAsNumber,
                                })
                              }
                            />
                          </td>
                          <td>{delta(line)}</td>
                          <td>
                            <button
                              type="button"
                              className="icon-button"
                              aria-label={'إزالة من الجرد ' + (lot?.batch || '')}
                              onClick={() => {
                                if (
                                  full &&
                                  !window.confirm('حذف تشغيلة يحوّل هذا الجرد إلى جزئي. متابعة؟')
                                )
                                  return;
                                setFull(false);
                                setLines(lines.filter((l) => l.batchId !== line.batchId));
                                setNotice('');
                              }}
                            >
                              <Trash2 size={16} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PharmacyPagination
                page={current}
                pageSize={pageSize}
                total={shown.length}
                onChange={go}
              />
            </>
          )}
          {!complete && (
            <p className="inv-caption">أدخل الكمية الفعلية لكل تشغيلة. اكتب صفراً عند نفادها.</p>
          )}
          {stale && (
            <p className="special-notice" role="alert">
              تغيّر رصيد تشغيلة أثناء الجرد. راجع الرصيد الحالي وأعد العدّ قبل الاعتماد.
            </p>
          )}
          {missing && (
            <button
              className="ui-button secondary"
              type="button"
              onClick={() => {
                const records = new Map(lines.map((l) => [l.batchId, l]));
                setLines(starter().map((l) => records.get(l.batchId) || l));
              }}
            >
              تغيّرت قائمة التشغيلات. تحديث نطاق الجرد الشامل
            </button>
          )}
        </section>
        <aside className="ui-card inv-panel">
          <div className="inv-row">
            <h2>
              <ClipboardCheck size={18} />
              مراجعة الجرد · {full ? 'جرد شامل' : 'جرد جزئي'}
            </h2>
            {complete && <span className="special-badge">اكتمل العدّ</span>}
          </div>
          <div>
            <div className="inv-row">
              <span className="inv-caption">تقدّم الجرد</span>
              <strong>
                {number(counted.length)} من {number(lines.length)} تشغيلات
              </strong>
            </div>
            <progress
              className="inv-progress"
              aria-label="تقدّم الجرد"
              value={counted.length}
              max={lines.length || 1}
            />
          </div>
          <h3>فروقات المخزون</h3>
          {different.length ? (
            <div className="inv-diffs">
              {different.slice(0, 100).map((l) => {
                const lot = byId.get(l.batchId);
                return (
                  <button
                    type="button"
                    className="inv-diff"
                    key={l.batchId}
                    onClick={() => {
                      setSearch('');
                      go(Math.floor(lines.indexOf(l) / pageSize));
                    }}
                  >
                    <span>
                      {lot?.name}
                      <small>
                        <bdi>{lot?.batch}</bdi> · {l.counted < l.expected ? 'نقص' : 'زيادة'}
                      </small>
                    </span>
                    {delta(l)}
                  </button>
                );
              })}
              {different.length > 100 && (
                <p className="inv-caption">
                  أول ١٠٠ فرق من أصل {number(different.length)}. التفاصيل كاملة في الجدول.
                </p>
              )}
            </div>
          ) : (
            <p className="inv-caption">لا توجد فروقات مسجّلة.</p>
          )}
          <label className="field">
            سبب تسوية المخزون
            <input
              dir="auto"
              minLength={3}
              maxLength={500}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setNotice('');
              }}
            />
          </label>
          <p className="inv-caption">تتغير أرصدة المخزون عند اعتماد التسوية فقط.</p>
          {notice && <p role="status">{notice}</p>}
          {error && (
            <p className="ui-error" role="alert">
              {error}
            </p>
          )}
          <div className="inv-row inv-actions">
            <button
              type="button"
              className="ui-button"
              disabled={!ready || !complete || stale || missing}
              onClick={() => void approve()}
            >
              <CheckCheck size={16} />
              اعتماد التسوية
            </button>
            <button
              type="button"
              className="ui-button secondary"
              disabled={!ready}
              onClick={() => void save()}
            >
              <Save size={16} />
              حفظ المسودة
            </button>
          </div>
        </aside>
      </fieldset>
    </div>
  );
}
