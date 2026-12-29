'use client';
import { useEffect, useState } from 'react';
import { Sun, Moon, Layers } from 'lucide-react';
type Theme = 'light' | 'dark' | 'glass' | 'glass-dark' | 'system';
export default function ThemeSwitch({
  label = 'اختيار مظهر الواجهة',
  locale = 'ar',
  defaultTheme = 'system',
}: { label?: string; locale?: 'ar' | 'en'; defaultTheme?: Theme } = {}) {
  const [theme, setTheme] = useState<Theme>(defaultTheme),
    [ready, setReady] = useState(false),
    [deviceDark, setDeviceDark] = useState(false);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const sync = () => {
      let value: Theme = defaultTheme;
      try {
        const saved = localStorage.getItem('clinicos-theme');
        if (['light', 'dark', 'glass', 'glass-dark', 'system'].includes(saved || ''))
          value = saved as Theme;
      } catch {}
      const { vetTheme, vetDefaultTheme } = document.documentElement.dataset;
      const clinicTheme = vetTheme || vetDefaultTheme;
      if (clinicTheme && ['light', 'dark', 'glass', 'glass-dark'].includes(clinicTheme))
        value = clinicTheme as Theme;
      setTheme(value);
      setDeviceDark(media.matches);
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
  }, [defaultTheme]);
  const dark = theme === 'dark' || theme === 'glass-dark' || (theme === 'system' && deviceDark),
    glass = theme === 'glass' || theme === 'glass-dark';
  const choose = (value: Theme) => {
    setTheme(value);
    document.documentElement.dataset.theme = value;
    if (document.documentElement.dataset.vetDefaultTheme !== undefined)
      document.documentElement.dataset.vetTheme = value;
    else {
      try {
        localStorage.setItem('clinicos-theme', value);
      } catch {}
    }
    window.dispatchEvent(new Event('clinicos-theme-change'));
  };
  return (
    <div className="theme-control appearance-toggles" role="group" aria-label={label}>
      <button
        type="button"
        className="appearance-circle"
        aria-label={locale === 'en' ? 'Dark mode' : 'الوضع الداكن'}
        aria-pressed={dark}
        title={
          locale === 'en'
            ? dark
              ? 'Enable light appearance'
              : 'Enable dark appearance'
            : dark
              ? 'تفعيل المظهر الفاتح'
              : 'تفعيل المظهر الداكن'
        }
        disabled={!ready}
        onClick={() => choose(glass ? (dark ? 'glass' : 'glass-dark') : dark ? 'light' : 'dark')}
      >
        {dark ? <Sun size={21} /> : <Moon size={21} />}
      </button>
      <button
        type="button"
        className="appearance-circle"
        aria-label={locale === 'en' ? 'Glass appearance' : 'التأثير الزجاجي'}
        aria-pressed={glass}
        title={
          locale === 'en'
            ? glass
              ? 'Disable glass appearance'
              : 'Enable glass appearance'
            : glass
              ? 'إيقاف التأثير الزجاجي'
              : 'تفعيل التأثير الزجاجي'
        }
        disabled={!ready}
        onClick={() => choose(glass ? (dark ? 'dark' : 'light') : dark ? 'glass-dark' : 'glass')}
      >
        <Layers size={21} />
      </button>
    </div>
  );
}
