import type { ReconciliationMapping } from '../../../../../../packages/contracts/src/pharmacy-reconciliation';
import type {
  SpecialistInvoice,
  SpecialistProduct,
} from '../../../../../../packages/contracts/src/specialist';
import { money } from '../shared';
type Line = ReconciliationMapping['lines'][number];
export default function ReconciliationLine({
  l,
  original,
  products,
  updateLine,
}: {
  l: Line;
  original: SpecialistInvoice['lines'][number];
  products: SpecialistProduct[];
  updateLine: (position: number, line: Line) => void;
}) {
  const product = products.find((p) => p.id === l.productId);
  return (
    <fieldset className="ui-card" key={l.position}>
      <legend>
        السطر {l.position + 1}: {original.name} — {original.quantity} × {money(original.price)}
      </legend>
      <div className="ui-form">
        <label>
          الصنف المطابق للسطر {l.position + 1}
          <select
            required
            value={l.productId}
            onChange={(e) =>
              updateLine(l.position, {
                ...l,
                productId: e.target.value,
                allocations: [{ batchId: '', quantity: 0 }],
              })
            }
          >
            <option value="">اختر الصنف من المستند</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.active === false ? ' (مؤرشف)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label>
          اسم الوحدة التاريخية للسطر {l.position + 1}
          <input
            dir="auto"
            required
            maxLength={80}
            value={l.unitLabel}
            onChange={(e) => updateLine(l.position, { ...l, unitLabel: e.target.value })}
          />
        </label>
        <label>
          عدد الوحدات الأساسية في الوحدة التاريخية للسطر {l.position + 1}
          <input
            type="number"
            min={1}
            max={100000}
            required
            value={l.factor}
            onChange={(e) => updateLine(l.position, { ...l, factor: Number(e.target.value) })}
          />
        </label>
        <p>
          المطلوب تخصيصه: {original.quantity * l.factor} {product?.unit || 'وحدة أساسية'}. استخدم
          التحويل التاريخي من المستند.
        </p>
        {l.allocations.map((allocation, index) => (
          <div className="full ui-form" key={index}>
            <label>
              تشغيلة السطر {l.position + 1} تخصيص {index + 1}
              <select
                required
                value={allocation.batchId}
                onChange={(e) =>
                  updateLine(l.position, {
                    ...l,
                    allocations: l.allocations.map((v, j) =>
                      j === index ? { ...v, batchId: e.target.value } : v,
                    ),
                  })
                }
              >
                <option value="">اختر التشغيلة الموثقة</option>
                {product?.batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batch} — انتهاء {b.expiresOn} — كلفة الوحدة {money(b.unitCost || 0)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              الكمية الأساسية للسطر {l.position + 1} تخصيص {index + 1}
              <input
                type="number"
                required
                min={1}
                max={1000000000}
                value={allocation.quantity}
                onChange={(e) =>
                  updateLine(l.position, {
                    ...l,
                    allocations: l.allocations.map((v, j) =>
                      j === index ? { ...v, quantity: Number(e.target.value) } : v,
                    ),
                  })
                }
              />
            </label>
            {l.allocations.length > 1 && (
              <button
                type="button"
                className="ui-button secondary"
                onClick={() =>
                  updateLine(l.position, {
                    ...l,
                    allocations: l.allocations.filter((_, j) => j !== index),
                  })
                }
              >
                حذف تخصيص {index + 1} من السطر {l.position + 1}
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          className="ui-button secondary"
          disabled={l.allocations.length >= 100}
          onClick={() =>
            updateLine(l.position, {
              ...l,
              allocations: [...l.allocations, { batchId: '', quantity: 0 }],
            })
          }
        >
          إضافة تشغيلة للسطر {l.position + 1}
        </button>
      </div>
    </fieldset>
  );
}
