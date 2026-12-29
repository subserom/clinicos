'use client';
import WorkspaceSearch from './workspace-search';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Clock3, CalendarDays } from 'lucide-react';
import ThemeSwitch from './theme';
import { useMinuteClock } from './use-minute-clock';

export default function WorkspaceBar() {
  const path = usePathname();
  if (!path || path === '/' || path.startsWith('/waiting')) return null;
  return <VisibleBar path={path} />;
}

function VisibleBar({ path }: { path: string }) {
  const now = useMinuteClock(),
    [language, setLanguage] = useState('ar'),
    [timezone, setTimezone] = useState('Asia/Baghdad');
  useEffect(() => {
    const syncContext = () => {
      setLanguage(document.documentElement.lang);
      setTimezone(document.documentElement.dataset.vetTimezone || 'Asia/Baghdad');
    };
    const observer = new MutationObserver(syncContext);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['lang', 'data-vet-timezone'],
    });
    syncContext();
    return () => {
      observer.disconnect();
    };
  }, []);
  const locale = language === 'en' ? 'en-GB' : 'ar-IQ';
  const zone =
    timezone === 'Asia/Baghdad' ? (language === 'en' ? 'Baghdad time' : 'توقيت بغداد') : timezone;
  const date = now?.toLocaleDateString(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: timezone,
    }),
    time = now?.toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: timezone,
    });
  return (
    <div
      className="global-theme"
      data-entry={path === '/welcome' || path === '/join' || path.startsWith('/login')}
    >
      <div className="workspace-bell-slot" />
      <ThemeSwitch
        defaultTheme={path.startsWith('/login') || path === '/join' ? 'dark' : 'system'}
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
      <WorkspaceSearch key={path} english={language === 'en'} />
      <div className="workspace-heading-slot" />
    </div>
  );
}
