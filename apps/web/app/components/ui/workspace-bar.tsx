'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Clock3, CalendarDays } from 'lucide-react';
import ThemeSwitch from './theme';
export default function WorkspaceBar() {
  const [now, setNow] = useState<Date | null>(null),
    path = usePathname(),
    [language, setLanguage] = useState('ar');
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 1000);
    const syncLanguage = () => setLanguage(document.documentElement.lang);
    const observer = new MutationObserver(syncLanguage);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    syncLanguage();
    return () => {
      clearInterval(id);
      observer.disconnect();
    };
  }, []);
  if (path.startsWith('/waiting')) return null;
  const locale = language === 'en' ? 'en-GB' : 'ar-IQ';
  const zone = language === 'en' ? 'Baghdad time' : 'توقيت بغداد';
  const date = now?.toLocaleDateString(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'Asia/Baghdad',
    }),
    time = now?.toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Baghdad',
    });
  return (
    <div
      className="global-theme"
      data-entry={
        path === '/' || path === '/welcome' || path === '/join' || path.startsWith('/login')
      }
    >
      <div className="workspace-bell-slot" />
      <ThemeSwitch
        label={language === 'en' ? 'Appearance' : undefined}
        locale={language === 'en' ? 'en' : 'ar'}
      />
      <time
        className="global-clock"
        dateTime={now?.toISOString()}
        aria-label={now ? [date, time, zone].join(language === 'en' ? ', ' : '، ') : zone}
      >
        <span>
          <Clock3 size={17} />
          {time || '—'}
        </span>
        <i />
        <span>
          <CalendarDays size={17} />
          {date || zone}
        </span>
      </time>
      <div className="workspace-heading-slot" />
    </div>
  );
}
