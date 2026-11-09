'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Sun, Moon, Monitor, Blend, MoonStar } from 'lucide-react';
type Theme = 'light' | 'dark' | 'glass' | 'glass-dark' | 'system';
export default function ThemeSwitch({ label = 'المظهر' }: { label?: string } = {}) {
  const complex = usePathname()?.startsWith('/complex');
  const [theme, setTheme] = useState<Theme>('system'),
    [ready, setReady] = useState(false);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      let value: Theme = complex ? 'glass' : 'system';
      try {
        const saved = localStorage.getItem('clinicos-theme');
        if (
          saved === 'light' ||
          saved === 'dark' ||
          saved === 'glass' ||
          saved === 'glass-dark' ||
          saved === 'system'
        )
          value = saved;
      } catch {}
      setTheme(value);
      document.documentElement.dataset.theme =
        value === 'system' ? (media.matches ? 'dark' : 'light') : value;
    };
    sync();
    setReady(true);
    media.addEventListener('change', sync);
    window.addEventListener('storage', sync);
    window.addEventListener('clinicos-theme-change', sync);
    return () => {
      media.removeEventListener('change', sync);
      window.removeEventListener('storage', sync);
      window.removeEventListener('clinicos-theme-change', sync);
    };
  }, [complex]);
  const choose = (value: Theme) => {
    setTheme(value);
    try {
      localStorage.setItem('clinicos-theme', value);
      window.dispatchEvent(new Event('clinicos-theme-change'));
    } catch {}
    document.documentElement.dataset.theme =
      value === 'system'
        ? matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : value;
  };
  return (
    <div className="theme-control" role="group" aria-label="اختيار مظهر الواجهة">
      <div className="theme-segments">
        <button
          type="button"
          title="فاتح"
          aria-label="المظهر الفاتح"
          aria-pressed={theme === 'light'}
          disabled={!ready}
          onClick={() => choose('light')}
        >
          <Sun size={19} />
          {complex && <span>فاتح</span>}
        </button>
        <button
          type="button"
          title="داكن"
          aria-label="المظهر الداكن"
          aria-pressed={theme === 'dark'}
          disabled={!ready}
          onClick={() => choose('dark')}
        >
          <Moon size={19} />
          {complex && <span>مظلم</span>}
        </button>
        <button
          type="button"
          title="زجاجي"
          aria-label="المظهر الزجاجي"
          aria-pressed={theme === 'glass'}
          disabled={!ready}
          onClick={() => choose('glass')}
        >
          <Blend size={19} />
          {complex && <span>زجاجي</span>}
        </button>
        {!complex && (
          <button
            type="button"
            title="زجاجي داكن"
            aria-label="المظهر الزجاجي الداكن"
            aria-pressed={theme === 'glass-dark'}
            disabled={!ready}
            onClick={() => choose('glass-dark')}
          >
            <MoonStar size={19} />
          </button>
        )}
      </div>
      {!complex && (
        <>
          <Monitor size={16} aria-hidden="true" />
          <select
            aria-label={label}
            disabled={!ready}
            value={theme}
            onChange={(e) => choose(e.target.value as Theme)}
          >
            <option value="light">فاتح</option>
            <option value="dark">داكن</option>
            <option value="glass">زجاجي</option>
            <option value="glass-dark">زجاجي داكن</option>
            <option value="system">حسب الجهاز</option>
          </select>
        </>
      )}
    </div>
  );
}
