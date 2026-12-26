'use client';

import { useEffect, useRef } from 'react';
import { Printer } from 'lucide-react';
import { create } from 'qrcode';
import { WorkbenchDialog } from './workbench-orders';
import { date, num, type QueueRow } from './shared';

export type BookingTicketContext = { org: string; branch: string; clinicName: string };
export type BookingTicketAction = 'preview' | 'print';

export default function BookingTicket({
  booking,
  context,
  action,
  close,
}: {
  booking: QueueRow;
  context: BookingTicketContext;
  action: BookingTicketAction;
  close: () => void;
}) {
  const article = useRef<HTMLElement>(null);
  const query = new URLSearchParams({
    org: context.org,
    branch: context.branch,
    view: 'queue',
    day: booking.day,
    entry: booking.id,
  });
  const href = new URL('/clinic?' + query, window.location.origin).href;

  async function print() {
    await document.fonts.ready;
    await article.current
      ?.querySelector('img')
      ?.decode()
      .catch(() => {});
    if (article.current?.isConnected) window.print();
  }

  useEffect(() => {
    if (action !== 'print') return;
    const frame = requestAnimationFrame(() => void print());
    return () => cancelAnimationFrame(frame);
  }, [action]);

  return (
    <WorkbenchDialog title="معاينة تذكرة الحجز" close={close}>
      {/* Use the printer's roll size while this dialog is open. */}
      <style media="print">{'@page { size: auto; margin: 2mm; }'}</style>
      <article className="workbench-print-body booking-ticket" ref={article}>
        {booking.clinicLogo && (
          <img
            src={booking.clinicLogo}
            alt="شعار العيادة"
            style={{ maxHeight: 65, maxWidth: 130 }}
          />
        )}
        <strong>{context.clinicName}</strong>
        <b>تذكرة الحجز</b>
        <span>رقم الدور</span>
        <strong className="booking-ticket-number">{num(booking.number)}</strong>
        <span>{booking.patient.name}</span>
        <span>{date(booking.day)}</span>
        <span>
          {booking.appointmentTime ? (
            <>
              موعد محدد · <bdi>{booking.appointmentTime}</bdi>
            </>
          ) : (
            'دور بالتسلسل'
          )}
        </span>
        <a className="booking-ticket-qr" href={href} aria-label="فتح الحجز في جدول المراجعين">
          <BookingQr value={href} />
        </a>
      </article>
      <button className="button primary no-print" type="button" onClick={() => void print()}>
        <Printer size={17} /> طباعة التذكرة
      </button>
    </WorkbenchDialog>
  );
}

export function BookingQr({ value, label = 'رمز QR للحجز' }: { value: string; label?: string }) {
  const { modules } = create(value, { errorCorrectionLevel: 'M' });
  const quietZone = 4;
  const size = modules.size + quietZone * 2;
  const path = [];
  for (let row = 0; row < modules.size; row++) {
    for (let column = 0; column < modules.size; column++) {
      if (modules.get(row, column)) path.push(`M${column + quietZone} ${row + quietZone}h1v1h-1z`);
    }
  }
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={size} height={size} fill="white" />
      <path d={path.join('')} fill="black" />
    </svg>
  );
}
