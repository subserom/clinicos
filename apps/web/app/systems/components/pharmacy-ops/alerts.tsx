'use client';

import { useState } from 'react';
import type { PharmacyAlert } from '../../../../../../packages/contracts/src/specialist';
import { baghdadDay } from '../../../../../../packages/config/src/clinic-time';
import { date, Empty, number } from '../shared';

export type PharmacyAlertAction = 'read' | 'archive' | 'restore';

export default function PharmacyAlerts({
  alerts,
  onChange,
}: {
  alerts: PharmacyAlert[];
  onChange: (key: string, action: PharmacyAlertAction) => Promise<void>;
}) {
  const [filter, setFilter] = useState<'active' | 'unread' | 'archived'>('active');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const rows = alerts.filter((alert) =>
    filter === 'archived'
      ? alert.archived
      : !alert.archived && (filter !== 'unread' || !alert.read),
  );
  const today = baghdadDay();
  async function action(key: string, change: PharmacyAlertAction) {
    setPending(true);
    setError('');
    try {
      await onChange(key, change);
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <section className="ui-card control-stack">
      <div className="actions compact" role="group" aria-label="تصفية الإشعارات">
        {(
          [
            ['active', 'النشطة'],
            ['unread', 'غير المقروءة'],
            ['archived', 'المؤرشفة'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={filter === value ? 'ui-button' : 'ui-button secondary'}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {error && (
        <p className="ui-error" role="alert">
          {error}
        </p>
      )}
      {rows.length ? (
        rows.map((alert) => (
          <article className="ui-card control-stack" key={alert.key}>
            <strong>
              {alert.kind === 'stock'
                ? 'مخزون منخفض'
                : alert.expiresOn! < today
                  ? 'تشغيلة منتهية الصلاحية'
                  : 'تشغيلة قاربت انتهاء الصلاحية'}
              {' · '}
              {alert.product}
            </strong>
            <p>
              {number(alert.remaining)} {alert.unit}
              {alert.batch && (
                <>
                  {' '}
                  · تشغيلة <bdi>{alert.batch}</bdi>
                </>
              )}
              {alert.expiresOn && <> · {date(alert.expiresOn)}</>}
            </p>
            <div className="actions compact">
              {!alert.read && !alert.archived && (
                <button
                  className="ui-button secondary"
                  disabled={pending}
                  onClick={() => void action(alert.key, 'read')}
                >
                  تحديد كمقروء
                </button>
              )}
              <button
                className="ui-button secondary"
                disabled={pending}
                onClick={() => void action(alert.key, alert.archived ? 'restore' : 'archive')}
              >
                {alert.archived ? 'استعادة' : 'أرشفة'}
              </button>
            </div>
          </article>
        ))
      ) : (
        <Empty>لا توجد إشعارات في هذا العرض.</Empty>
      )}
    </section>
  );
}
