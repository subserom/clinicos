import SettingsTabs from '../components/ui/settings-tabs';
import { useRef, useState, type FormEvent } from 'react';
import {
  vetStockCategories,
  type VetStockProduct,
} from '../../../../packages/contracts/src/vet-stock';
import { vetStockText } from '../../../../packages/localization/src/vet-stock';
import { WorkbenchDialog } from '../clinic/workbench-orders';
import { queueText, type VetLocale } from './booking-form';
import { vetError } from './clinic-fields';
import { dateLabel, RecordError, request, useData } from './records/shared';

type Product = VetStockProduct & { expiring: boolean };
type Command = 'addItem' | 'receive' | 'dispense' | 'adjust' | 'waste' | 'expired' | 'return';
type Modal =
  | { type: 'addItem'; item?: undefined }
  | { type: Exclude<Command, 'addItem'>; item: Product; lotId?: string; movementId?: string };
type StockPrescription = {
  revisionId: string;
  line: number;
  drug: string;
  quantity: string;
  quantityUnit: string;
  animal: { animalName: string; animalNumber: string };
};
type Movement = {
  id: string;
  action: Exclude<Command, 'addItem'>;
  createdAt: string;
  reason: string;
  returnOfId?: string | null;
  allocations: { lotId: string; lot: { lot: string; expiry: string | null }; delta: string }[];
};
type Key = Parameters<typeof vetStockText>[1];

export default function VetStock({ base, locale }: { base: string; locale: VetLocale }) {
  const t = (id: Key) => vetStockText(locale, id);
  const [revision, refresh] = useState(0),
    [page, setPage] = useState(1);
  const [search, setSearch] = useState(''),
    [modal, setModal] = useState<Modal>();
  const [history, showHistory] = useState<Product>();
  const [historyPage, setHistoryPage] = useState(1);
  const data = useData<{ rows: Product[]; pages: number }>(
    base + '/stock?' + new URLSearchParams({ page: String(page), q: search }),
    revision,
    200,
  );
  const movements = useData<{ rows: Movement[]; more: boolean }>(
    history ? base + '/stock/' + history.id + '/movements?page=' + historyPage : '',
    revision,
  );
  const sections = [
    { id: 'items', label: locale === 'ar' ? 'الأصناف والتشغيلات' : 'Products and lots' },
    { id: 'count', label: locale === 'ar' ? 'الجرد' : 'Stock count' },
    { id: 'history', label: t('movements') },
  ];
  return (
    <div className="ui-form vet-stock-tabs">
      <SettingsTabs
        label={t('stock')}
        activeOnly
        tabs={sections.map(({ id: mode, label }) => ({
          id: mode,
          label,
          content: (
            <section className="ui-card ui-form">
              <div className="actions">
                <label className="field">
                  <span>{t('search')}</span>
                  <input
                    type="search"
                    maxLength={120}
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="ui-button primary"
                  hidden={mode !== 'items'}
                  onClick={() => setModal({ type: 'addItem' })}
                >
                  {t('newItem')}
                </button>
              </div>
              {!!data?.error && <p role="alert">{vetError(data.error, locale)}</p>}
              {data?.data?.rows.length === 0 && <p>{t('empty')}</p>}
              {!!data?.data?.rows.length && (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        {(['item', 'category', 'available', 'lots', 'actions'] as const).map(
                          (id) => (
                            <th
                              key={id}
                              hidden={
                                (mode === 'history' && id === 'lots') ||
                                (mode === 'count' && id === 'actions')
                              }
                            >
                              {t(id)}
                            </th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {data.data.rows.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <strong>{item.name}</strong>
                            <small>
                              <bdi>{item.sku}</bdi> {item.supplier}
                            </small>
                          </td>
                          <td>{t(item.category)}</td>
                          <td>
                            {item.available} {item.unit}
                            {Number(item.available) <= Number(item.reorderLevel) && (
                              <small>{t('low')}</small>
                            )}
                            {item.expiring && <small>{t('expiring')}</small>}
                          </td>
                          <td hidden={mode === 'history'}>
                            {mode !== 'history' && !!item.lots.length && (
                              <details open={mode === 'count' || undefined}>
                                <summary>{t('lots')}</summary>
                                {item.lots.map((lot) => (
                                  <section key={lot.id} className="vet-diagnostic-card">
                                    <strong>{lot.lot}</strong> · {lot.onHand} {item.unit}
                                    <small>
                                      {lot.expiry ? dateLabel(lot.expiry, locale) : '—'} ·{' '}
                                      {lot.location}
                                    </small>
                                    <div className="actions">
                                      {(['adjust', 'waste', 'expired'] as const).map((type) => (
                                        <button
                                          key={type}
                                          className="text-button"
                                          onClick={() => setModal({ type, item, lotId: lot.id })}
                                        >
                                          {t(type)}
                                        </button>
                                      ))}
                                    </div>
                                  </section>
                                ))}
                              </details>
                            )}
                          </td>
                          <td hidden={mode === 'count'}>
                            <div className="actions">
                              <button
                                hidden={mode !== 'items'}
                                className="text-button"
                                type="button"
                                onClick={() => setModal({ type: 'receive', item })}
                              >
                                {t('receive')}
                              </button>
                              <button
                                hidden={mode !== 'items'}
                                className="text-button"
                                type="button"
                                onClick={() => setModal({ type: 'dispense', item })}
                              >
                                {t('dispense')}
                              </button>
                              <button
                                className="text-button"
                                type="button"
                                onClick={() => {
                                  showHistory(item);
                                  setHistoryPage(1);
                                }}
                              >
                                {t('movements')}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {data?.data && (page > 1 || data.data.pages > 1) && (
                <div className="actions">
                  <button
                    className="ui-button secondary"
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                  >
                    {queueText(locale, 'previous')}
                  </button>
                  <span>
                    {page} / {data.data.pages}
                  </span>
                  <button
                    className="ui-button secondary"
                    disabled={page >= data.data.pages}
                    onClick={() => setPage(page + 1)}
                  >
                    {queueText(locale, 'next')}
                  </button>
                </div>
              )}
            </section>
          ),
        }))}
      />
      {history && !modal && (
        <WorkbenchDialog
          title={t('movements')}
          language={locale}
          close={() => showHistory(undefined)}
        >
          <strong>{history.name}</strong>
          {!!movements?.error && <p role="alert">{vetError(movements.error, locale)}</p>}
          {movements?.data?.rows.length === 0 && <p>{t('historyEmpty')}</p>}
          {movements?.data?.rows.map((movement) => (
            <article className="ui-card vet-diagnostic-card" key={movement.id}>
              <strong>{t(movement.action)}</strong> · {dateLabel(movement.createdAt, locale)}
              {movement.allocations.map((row) => (
                <p key={row.lotId}>
                  <bdi>
                    {row.lot.lot} · {row.delta} {history.unit}
                  </bdi>
                </p>
              ))}
              {movement.reason && <p>{movement.reason}</p>}
              {movement.action === 'dispense' &&
                !movements.data?.rows.some((entry) => entry.returnOfId === movement.id) && (
                  <button
                    className="text-button"
                    onClick={() =>
                      setModal({ type: 'return', item: history, movementId: movement.id })
                    }
                  >
                    {t('return')}
                  </button>
                )}
            </article>
          ))}
          {movements?.data && (historyPage > 1 || movements.data.more) && (
            <div className="actions">
              <button
                className="ui-button secondary"
                disabled={historyPage <= 1}
                onClick={() => setHistoryPage(historyPage - 1)}
              >
                {queueText(locale, 'previous')}
              </button>
              <button
                className="ui-button secondary"
                disabled={!movements.data.more}
                onClick={() => setHistoryPage(historyPage + 1)}
              >
                {queueText(locale, 'next')}
              </button>
            </div>
          )}
        </WorkbenchDialog>
      )}
      {modal && (
        <StockDialog
          key={modal.type}
          modal={modal}
          base={base}
          locale={locale}
          close={() => setModal(undefined)}
          complete={() => {
            refresh((n) => n + 1);
            setModal(undefined);
          }}
        />
      )}
    </div>
  );
}

function StockDialog({
  modal,
  base,
  locale,
  close,
  complete,
}: {
  modal: Modal;
  base: string;
  locale: VetLocale;
  close: () => void;
  complete: () => void;
}) {
  const t = (id: Key) => vetStockText(locale, id);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>();
  const [rx, setRx] = useState<StockPrescription>();
  const attempt = useRef<{ fingerprint: string; key: string }>(null);
  const prescriptions = useData<StockPrescription[]>(
    modal.type === 'dispense' ? base + '/stock/prescriptions' : '',
  );
  const eligible = prescriptions?.data?.filter(
    (line) =>
      modal.item &&
      line.drug.toLowerCase() === modal.item.name.toLowerCase() &&
      line.quantityUnit === modal.item.unit,
  );
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields: Record<string, unknown> = Object.fromEntries(new FormData(e.currentTarget));
    delete fields.rx;
    for (const key of ['saleIqd', 'unitCostIqd'])
      if (key in fields) fields[key] = Number(fields[key]);
    for (const key of ['expiry', 'manufactureDay']) if (!fields[key]) delete fields[key];
    const data =
      modal.type === 'addItem'
        ? { ...fields, refrigerated: fields.refrigerated === 'on' }
        : {
            ...fields,
            action: modal.type,
            itemId: modal.item.id,
            lotId: modal.lotId,
            movementId: modal.movementId,
            ...(rx
              ? {
                  quantity: rx.quantity,
                  prescription: { revisionId: rx.revisionId, line: rx.line },
                }
              : {}),
          };
    const fingerprint = JSON.stringify(data);
    if (attempt.current?.fingerprint !== fingerprint)
      attempt.current = { fingerprint, key: crypto.randomUUID() };
    setBusy(true);
    setError(undefined);
    try {
      await request(base + '/stock/' + (modal.type === 'addItem' ? 'items' : 'movements'), 'POST', {
        ...data,
        requestKey: attempt.current.key,
      });
      complete();
    } catch (failure) {
      setError(failure instanceof RecordError ? failure.status : failure);
    } finally {
      setBusy(false);
    }
  }
  const field = (name: Key, type = 'text', required = true, value?: string) => (
    <label className="field" key={name}>
      <span>{t(name)}</span>
      <input
        name={name}
        dir="auto"
        type={type}
        required={required}
        min={type === 'number' ? 0 : undefined}
        maxLength={160}
        defaultValue={value}
      />
    </label>
  );
  return (
    <WorkbenchDialog
      title={t(modal.type === 'addItem' ? 'newItem' : modal.type)}
      language={locale}
      close={close}
      busy={busy}
    >
      <form className="ui-form" onSubmit={save}>
        <fieldset className="ui-form" disabled={busy}>
          {modal.item && (
            <strong>
              {modal.item.name} · {modal.item.unit}
            </strong>
          )}
          <div className="vet-fields">
            {modal.type === 'addItem' && (
              <>
                {field('sku')}
                {field('name')}
                {field('barcode', 'text', false)}
                <label className="field">
                  <span>{t('category')}</span>
                  <select name="category">
                    {vetStockCategories.map((category) => (
                      <option key={category} value={category}>
                        {t(category)}
                      </option>
                    ))}
                  </select>
                </label>
                {field('unit')}
                {field('supplier', 'text', false)}
                {field('manufacturer', 'text', false)}
                {field('storage', 'text', false)}
                {field('reorderLevel', 'text', true, '0')}
                {field('saleIqd', 'number', true, '0')}
                <label className="vet-template-checkbox">
                  <input name="refrigerated" type="checkbox" />
                  {t('refrigerated')}
                </label>
              </>
            )}
            {modal.type === 'receive' && (
              <>
                {field('lot')}
                {field('quantity')}
                {field('location', 'text', false)}
                {field('manufactureDay', 'date', false)}
                {field('expiry', 'date', false)}
                {field('unitCostIqd', 'number', true, '0')}
              </>
            )}
            {modal.type === 'dispense' && !!eligible?.length && (
              <label className="field">
                <span>{t('prescribed')}</span>
                <select
                  value={rx ? rx.revisionId + ':' + rx.line : ''}
                  onChange={(e) =>
                    setRx(
                      eligible.find(
                        (candidate) =>
                          candidate.revisionId + ':' + candidate.line === e.target.value,
                      ),
                    )
                  }
                >
                  <option value="">{t('manual')}</option>
                  {eligible.map((line) => (
                    <option
                      key={line.revisionId + ':' + line.line}
                      value={line.revisionId + ':' + line.line}
                    >
                      {line.animal.animalName || line.animal.animalNumber} · {line.quantity}{' '}
                      {line.quantityUnit}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {modal.type !== 'addItem' && modal.type !== 'receive' && (
              <>
                {modal.type !== 'return' &&
                  (rx ? (
                    <p>
                      {t('quantity')} · {rx.quantity} {rx.quantityUnit}
                    </p>
                  ) : (
                    field('quantity')
                  ))}
                {field('reason')}
              </>
            )}
          </div>
          {!!error && <p role="alert">{vetError(error, locale)}</p>}
          <button className="ui-button primary">{t('save')}</button>
        </fieldset>
      </form>
    </WorkbenchDialog>
  );
}
