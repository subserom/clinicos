'use client';
import type { Medication } from '../../../../packages/contracts/src/clinical-documents';
export default function PrescriptionLines({ items }: { items: Medication[] }) {
  return (
    <ol dir="rtl" style={{ paddingInlineStart: 24 }}>
      {items.map((item, i) => (
        <li
          key={item.id}
          style={{
            breakInside: 'avoid',
            border: '1px solid',
            borderRadius: 8,
            padding: 12,
            marginBottom: 12,
            overflowWrap: 'anywhere',
          }}
        >
          <h3>
            {i + 1}. {item.name} · {item.form} · {item.strength}
          </h3>
          <p>
            <b>الجرعة المكتوبة:</b> {item.dose}
          </p>
          <p>
            <b>التكرار:</b> {item.frequency} · <b>المدة:</b> {item.duration}
          </p>
          <p>
            <b>التعليمات:</b> {item.instructions || '—'}
          </p>
        </li>
      ))}
    </ol>
  );
}
