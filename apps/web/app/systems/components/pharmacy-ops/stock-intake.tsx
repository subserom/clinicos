'use client';

import { useState } from 'react';
import { Plus, ScanLine, Trash2 } from 'lucide-react';
import type { SpecialistData } from '../../../../../../packages/contracts/src/specialist';
import { baghdadDay } from '../../../../../../packages/config/src/clinic-time';
import { api, EntryDialog, money } from '../shared';

const units = ['علبة', 'شريط', 'حبة', 'عبوة'];
const newLine = () => ({
  key: crypto.randomUUID(),
  productId: '',
  search: '',
  name: '',
  scientificName: '',
  barcode: '',
  strength: '',
  category: 'medicine',
  form: '',
  size: '',
  unit: 'علبة',
  price: '',
  boxFactor: '',
  boxPrice: '',
  quantity: '1',
  unitCost: '',
  batch: '',
  expiresOn: '',
  bonus: '',
  bonusMode: 'count',
  bonusReceived: '',
});
type Line = ReturnType<typeof newLine>;
const numberText = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 15));

function readStockBarcode(raw: string) {
  const readable = /^\(01\)(\d{14})/.exec(raw);
  if (readable) {
    return {
      barcode: readable[1],
      lot: /\(10\)([^()]{1,20})/.exec(raw)?.[1].trim(),
      expiry: /\(17\)(\d{6})(?=\(|$)/.exec(raw)?.[1],
      gs1: true,
    };
  }
  const scanner = /^\]d201(\d{14})(.*)$/s.exec(raw);
  if (!scanner) return { barcode: raw, gs1: false };
  let rest = scanner[2];
  let lot: string | undefined;
  let expiry: string | undefined;
  while (rest) {
    if (rest.startsWith('\x1d')) {
      rest = rest.slice(1);
    } else if (/^17\d{6}/.test(rest)) {
      expiry = rest.slice(2, 8);
      rest = rest.slice(8);
    } else if (/^(10|21)/.test(rest)) {
      const [value, ...following] = rest.slice(2).split('\x1d');
      if (rest.startsWith('10') && value.length > 0 && value.length <= 20) lot = value;
      rest = following.join('\x1d');
    } else {
      break;
    }
  }
  return { barcode: scanner[1], lot, expiry, gs1: true };
}

export default function StockIntake({
  data,
  base,
  refresh,
  onClose,
}: {
  data: SpecialistData;
  base: string;
  refresh: () => Promise<void>;
  onClose: () => void;
}) {
  const [lines, setLines] = useState(() => [newLine()]);
  const [supplier, setSupplier] = useState('');
  const [mode, setMode] = useState<'purchase' | 'opening'>('purchase');
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState('');
  const purchase = mode === 'purchase';
  const products = data.products.filter((p) => p.active !== false);
  const update = (key: string, changes: Partial<Line>) =>
    setLines((old) => old.map((line) => (line.key === key ? { ...line, ...changes } : line)));
  const bonusOf = (line: Line) => {
    if (!purchase) return 0;
    if (line.bonusMode === 'count') return Number(line.bonus);
    const calculated = (Number(line.quantity) * Number(line.bonus)) / 100;
    return Number.isInteger(calculated) && line.bonusReceived === ''
      ? calculated
      : Number(line.bonusReceived);
  };
  const total = lines.reduce((sum, line) => {
    const product = products.find((p) => p.id === line.productId);
    const factor = product?.units?.find((unit) => unit.label === line.unit)?.factor ?? 1;
    return sum + Number(line.quantity) * Number(line.unitCost) * factor;
  }, 0);
  const select = (line: Line, product: (typeof products)[number]) =>
    update(line.key, { productId: product.id, unit: product.unit, search: product.name });

  function scan(line: Line) {
    const raw = line.search.trim();
    if (!raw) return;
    const { barcode, gs1, lot, expiry } = readStockBarcode(raw);
    const existing = products.find(
      (product) =>
        product.barcode === barcode ||
        (gs1 &&
          /^\d{8,14}$/.test(product.barcode) &&
          product.barcode.padStart(14, '0') === barcode),
    );
    const changes: Partial<Line> = existing
      ? { productId: existing.id, unit: existing.unit, search: existing.name }
      : { productId: '', barcode };
    if (lot) changes.batch = lot;
    if (expiry && expiry.slice(4) !== '00') {
      const date = `20${expiry.slice(0, 2)}-${expiry.slice(2, 4)}-${expiry.slice(4)}`;
      const parsed = new Date(date + 'T00:00:00Z');
      if (Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === date)
        changes.expiresOn = date;
    }
    update(line.key, changes);
  }

  return (
    <EntryDialog
      key={revision}
      title="إضافة للمخزون"
      className="pharmacy-product-dialog"
      fields={[]}
      onClose={onClose}
      onSave={async (form, requestKey) => {
        const payload = {
          requestKey,
          purchase: purchase
            ? {
                contactId: supplier === 'new' ? undefined : supplier,
                newSupplier:
                  supplier === 'new'
                    ? { name: form.supplierName, phone: form.supplierPhone }
                    : undefined,
                supplierReference: form.reference,
                day: form.day,
                paid: Number(form.paid),
                method: form.method,
                channel: form.channel,
                representative: form.representative,
              }
            : undefined,
          lines: lines.map((line) => {
            const existing = products.find((product) => product.id === line.productId);
            return {
              productId: existing?.id,
              version: existing?.version,
              product: existing
                ? undefined
                : {
                    name: line.name,
                    scientificName: line.scientificName,
                    strength: line.strength,
                    category: line.category,
                    form: line.form,
                    size: line.size,
                    barcode: line.barcode,
                    unit: line.unit,
                    price: Number(line.price),
                    units:
                      line.unit === 'شريط' && line.boxFactor
                        ? [
                            {
                              label: 'علبة',
                              factor: Number(line.boxFactor),
                              price: Number(line.boxPrice),
                            },
                          ]
                        : [],
                  },
              unit: line.unit,
              quantity: Number(line.quantity),
              batch: line.batch,
              expiresOn: line.expiresOn,
              bonus: bonusOf(line),
              unitCost: line.unitCost === '' ? undefined : Number(line.unitCost),
            };
          }),
        };
        await api(base + '/stock-intake', payload);
        if (!form.continue) {
          onClose();
          await refresh();
          return;
        }
        setLines([newLine()]);
        setSupplier('');
        setRevision((current) => current + 1);
        setMessage('تم حفظ البضاعة. يمكنك إدخال بقية الأصناف.');
        await refresh();
      }}
    >
      {message && (
        <p role="status" className="full">
          {message}
        </p>
      )}
      <div className="full pharmacy-intake-modes" dir="rtl" role="group" aria-label="نوع الإدخال">
        <button
          type="button"
          className={purchase ? 'ui-button' : 'ui-button secondary'}
          aria-pressed={purchase}
          onClick={() => setMode('purchase')}
        >
          فاتورة شراء
        </button>
        <button
          type="button"
          className={purchase ? 'ui-button secondary' : 'ui-button'}
          aria-pressed={!purchase}
          onClick={() => setMode('opening')}
        >
          رصيد افتتاحي
        </button>
      </div>
      {purchase && (
        <>
          <label>
            المورد أو المذخر
            <select value={supplier} onChange={(event) => setSupplier(event.target.value)} required>
              <option value="" disabled>
                اختر المورد
              </option>
              <option value="new">إضافة مورد من هنا</option>
              {data.contacts
                .filter((contact) => contact.kind === 'supplier')
                .map((contact) => (
                  <option key={contact.id} value={contact.id}>
                    {contact.name}
                  </option>
                ))}
            </select>
          </label>
          {supplier === 'new' && (
            <>
              <label>
                اسم المورد
                <input name="supplierName" required minLength={2} maxLength={160} />
              </label>
              <label>
                هاتف المورد
                <input name="supplierPhone" maxLength={40} />
              </label>
            </>
          )}
          <label>
            جهة الشراء
            <select name="channel">
              <option value="direct">دايركت من الشركة</option>
              <option value="distributor">عن طريق المذخر</option>
            </select>
          </label>
          <label>
            المندوب
            <input name="representative" maxLength={160} />
          </label>
          <label>
            رقم فاتورة المورد
            <input name="reference" maxLength={120} />
          </label>
          <label>
            تاريخ الفاتورة
            <input name="day" type="date" defaultValue={baghdadDay()} max={baghdadDay()} required />
          </label>
          <label>
            طريقة الدفع
            <select name="method">
              <option value="cash">نقدًا</option>
              <option value="card">بطاقة</option>
              <option value="transfer">تحويل</option>
            </select>
          </label>
        </>
      )}
      {lines.map((line, index) => {
        const product = products.find((p) => p.id === line.productId);
        const query = numberText(line.search);
        const matches =
          query && !product
            ? products
                .filter((p) =>
                  [p.name, p.scientificName, p.barcode].some((value) =>
                    numberText(value).includes(query),
                  ),
                )
                .slice(0, 8)
            : [];
        const unitOptions = product
          ? [product.unit, ...(product.units || []).map((unit) => unit.label)]
          : units;
        const factor = product?.units?.find((unit) => unit.label === line.unit)?.factor ?? 1;
        return (
          <fieldset key={line.key} className="full pharmacy-intake-line">
            <legend>الصنف {index + 1}</legend>
            <div className="pharmacy-intake-search">
              <label>
                بحث بالاسم أو الباركود
                <input
                  aria-label="بحث بالاسم أو الباركود"
                  dir="auto"
                  value={line.search}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      scan(line);
                    }
                  }}
                  onChange={(event) =>
                    update(line.key, { search: event.target.value, productId: '' })
                  }
                />
              </label>
              <button type="button" className="ui-button secondary" onClick={() => scan(line)}>
                <ScanLine size={16} /> قراءة الباركود
              </button>
            </div>
            {matches.length > 0 && (
              <div className="actions full">
                {matches.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="ui-button secondary"
                    onClick={() => select(line, p)}
                  >
                    {[p.name, p.strength, p.form, p.size, p.unit].filter(Boolean).join(' · ')}
                  </button>
                ))}
              </div>
            )}
            {!product && (
              <div className="pharmacy-intake-fields pharmacy-intake-definition">
                <label>
                  الاسم التجاري
                  <input
                    required
                    value={line.name}
                    onChange={(e) => update(line.key, { name: e.target.value })}
                  />
                </label>
                <label>
                  الاسم العلمي
                  <input
                    value={line.scientificName}
                    onChange={(e) => update(line.key, { scientificName: e.target.value })}
                  />
                </label>
                <label>
                  التصنيف
                  <select
                    value={line.category}
                    onChange={(e) => update(line.key, { category: e.target.value })}
                  >
                    {Object.entries({
                      medicine: 'دواء',
                      cosmetic: 'تجميل',
                      supplement: 'مكمل',
                      medical_supply: 'مستلزم طبي',
                      personal_care: 'عناية شخصية',
                      other: 'أخرى',
                    }).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  الشكل
                  <input
                    value={line.form}
                    placeholder="كبسول، شراب، كريم…"
                    onChange={(e) => update(line.key, { form: e.target.value })}
                  />
                </label>
                <label>
                  التركيز
                  <input
                    value={line.strength}
                    onChange={(e) => update(line.key, { strength: e.target.value })}
                  />
                </label>
                <label>
                  الحجم
                  <input
                    value={line.size}
                    onChange={(e) => update(line.key, { size: e.target.value })}
                  />
                </label>
                <label>
                  باركود الصنف
                  <input
                    dir="ltr"
                    value={line.barcode}
                    onChange={(e) => update(line.key, { barcode: e.target.value })}
                  />
                </label>
                <label>
                  سعر بيع الوحدة
                  <input
                    type="number"
                    min="0"
                    required
                    value={line.price}
                    onChange={(e) => update(line.key, { price: e.target.value })}
                  />
                </label>
              </div>
            )}
            <div className="pharmacy-intake-fields">
              <label>
                {product ? 'وحدة الكمية' : 'وحدة الرصيد الأساسية'}
                <select
                  value={line.unit}
                  onChange={(e) => update(line.key, { unit: e.target.value })}
                >
                  {unitOptions.map((unit) => (
                    <option key={unit}>{unit}</option>
                  ))}
                </select>
              </label>
              {!product && line.unit === 'شريط' && (
                <>
                  <label>
                    عدد الشرائط بالعلبة
                    <input
                      type="number"
                      min="2"
                      max="1000"
                      value={line.boxFactor}
                      onChange={(e) => update(line.key, { boxFactor: e.target.value })}
                    />
                  </label>
                  {line.boxFactor && (
                    <label>
                      سعر العلبة
                      <input
                        type="number"
                        min="0"
                        required
                        value={line.boxPrice}
                        onChange={(e) => update(line.key, { boxPrice: e.target.value })}
                      />
                    </label>
                  )}
                </>
              )}
              <label>
                {purchase ? 'الكمية المدفوعة' : 'الكمية'}
                <input
                  type="number"
                  min="1"
                  max="100000"
                  required
                  value={line.quantity}
                  onChange={(e) => update(line.key, { quantity: e.target.value })}
                />
              </label>
              <label>
                الصلاحية
                <input
                  type="date"
                  required
                  value={line.expiresOn}
                  onChange={(e) => update(line.key, { expiresOn: e.target.value })}
                />
              </label>
              <label>
                رقم التشغيلة (اختياري)
                <input
                  value={line.batch}
                  onChange={(e) => update(line.key, { batch: e.target.value })}
                />
              </label>
              <label>
                تكلفة الوحدة الأساسية (د.ع)
                <input
                  type="number"
                  min="0"
                  required={purchase}
                  value={line.unitCost}
                  onChange={(e) => update(line.key, { unitCost: e.target.value })}
                />
              </label>
            </div>
            {purchase && (
              <div className="pharmacy-intake-fields">
                <label>
                  طريقة البونص
                  <select
                    value={line.bonusMode}
                    onChange={(e) =>
                      update(line.key, { bonusMode: e.target.value, bonusReceived: '' })
                    }
                  >
                    <option value="count">عدد</option>
                    <option value="percent">نسبة مئوية</option>
                  </select>
                </label>
                <label>
                  البونص
                  <input
                    type="number"
                    min="0"
                    max="100000"
                    value={line.bonus}
                    onChange={(e) => update(line.key, { bonus: e.target.value, bonusReceived: '' })}
                  />
                </label>
                {line.bonusMode === 'percent' && (
                  <label>
                    عدد البونص المستلم فعليًا
                    <input
                      type="number"
                      min="0"
                      max="100000"
                      required={
                        !Number.isInteger((Number(line.quantity) * Number(line.bonus)) / 100)
                      }
                      value={line.bonusReceived}
                      onChange={(e) => update(line.key, { bonusReceived: e.target.value })}
                    />
                  </label>
                )}
              </div>
            )}
            <p className="pharmacy-intake-quantity">
              الداخل للمخزون: {(Number(line.quantity) + bonusOf(line)) * factor}{' '}
              {product?.unit ?? line.unit}
            </p>
            {lines.length > 1 && (
              <button
                type="button"
                className="ui-button secondary"
                onClick={() => setLines((old) => old.filter((item) => item.key !== line.key))}
              >
                <Trash2 size={16} /> حذف السطر
              </button>
            )}
          </fieldset>
        );
      })}
      <button
        type="button"
        className="ui-button secondary"
        disabled={lines.length >= 100}
        onClick={() => setLines((old) => [...old, newLine()])}
      >
        <Plus size={16} /> إضافة سطر
      </button>
      {purchase && (
        <label>
          المدفوع من {money(total)}
          <input name="paid" type="number" min="0" max={total} defaultValue={0} required />
        </label>
      )}
      <label className="check full">
        <input type="checkbox" name="continue" /> متابعة الإضافة بعد الحفظ
      </label>
    </EntryDialog>
  );
}
