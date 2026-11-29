'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Clock3, CalendarDays } from 'lucide-react';
import ThemeSwitch from './theme';
export default function WorkspaceBar() {
  const [now, setNow] = useState<Date | null>(null),
    path = usePathname();
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  if (path.startsWith('/waiting')) return null;
  const date = now?.toLocaleDateString('ar-IQ', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'Asia/Baghdad',
    }),
    time = now?.toLocaleTimeString('ar-IQ', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Baghdad',
    });
  return (
    <div className="global-theme">
      <div className="workspace-bell-slot" />
      <ThemeSwitch />
      <time
        className="global-clock"
        dateTime={now?.toISOString()}
        aria-label={now ? `${date}، ${time}، توقيت بغداد` : 'توقيت بغداد'}
      >
        <span>
          <Clock3 size={17} />
          {time || '—'}
        </span>
        <i />
        <span>
          <CalendarDays size={17} />
          {date || 'توقيت بغداد'}
        </span>
      </time>
      <div className="workspace-heading-slot" />
    </div>
  );
}
