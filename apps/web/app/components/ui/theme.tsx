'use client';
import { useEffect, useState } from 'react';
import { SunMoon } from 'lucide-react';
export default function ThemeSwitch() {
  const [theme, setTheme] = useState('system');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setTheme(localStorage.getItem('clinicos-theme') || 'system');
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const value = localStorage.getItem('clinicos-theme') || 'system';
      document.documentElement.dataset.theme =
        value === 'system' ? (media.matches ? 'dark' : 'light') : value;
    };
    apply();
    setReady(true);
    media.addEventListener('change', apply);
    const sync = () => {
      setTheme(localStorage.getItem('clinicos-theme') || 'system');
      apply();
    };
    window.addEventListener('storage', sync);
    return () => {
      media.removeEventListener('change', apply);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return (
    <label className="theme-control">
      <SunMoon size={17} aria-hidden="true" />
      <span>المظهر</span>
      <select
        aria-label="المظهر"
        disabled={!ready}
        value={theme}
        onChange={(e) => {
          const v = e.target.value;
          setTheme(v);
          localStorage.setItem('clinicos-theme', v);
          document.documentElement.dataset.theme =
            v === 'system'
              ? matchMedia('(prefers-color-scheme: dark)').matches
                ? 'dark'
                : 'light'
              : v;
        }}
      >
        <option value="light">فاتح</option>
        <option value="dark">داكن</option>
        <option value="system">حسب الجهاز</option>
      </select>
    </label>
  );
}
