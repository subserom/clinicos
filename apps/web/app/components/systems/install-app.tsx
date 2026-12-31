'use client';

import { Download, X } from 'lucide-react';
import { useEffect, useState } from 'react';

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export default function InstallApp() {
  const [promptEvent, setPromptEvent] = useState<InstallPrompt | null>(null);
  const [ios, setIos] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches ||
        ('standalone' in navigator && (navigator as Navigator & { standalone?: boolean }).standalone)) return;

    setIos(/iPhone|iPad|iPod/i.test(navigator.userAgent));
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPrompt);
    };
    const onInstalled = () => setPromptEvent(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!promptEvent && !ios) return null;

  async function install() {
    if (!promptEvent) {
      setShowGuide(true);
      return;
    }
    await promptEvent.prompt();
    await promptEvent.userChoice;
    setPromptEvent(null);
  }

  return (
    <>
      <button type="button" onClick={install} aria-label="تثبيت التطبيق" title="تثبيت التطبيق">
        <Download aria-hidden="true" />
        <span>تثبيت التطبيق</span>
      </button>
      {showGuide && (
        <div role="dialog" aria-modal="true" aria-label="تثبيت التطبيق" style={{ position: 'fixed', inset: 0, zIndex: 100, display: 'grid', placeItems: 'center', background: '#020a16c9', whiteSpace: 'normal', padding: 20 }}>
          <div style={{ maxWidth: 420, width: '100%', padding: 24, borderRadius: 20, border: '1px solid #3e8094', background: '#102b3a', color: '#fff', lineHeight: 1.9, boxShadow: '0 20px 60px #0008' }}>
            <button type="button" onClick={() => setShowGuide(false)} aria-label="إغلاق" style={{ float: 'left', background: 'transparent', border: 0, color: 'inherit' }}><X aria-hidden="true" /></button>
            <strong>تثبيت OS على الآيفون أو الآيباد</strong>
            <p>افتح هذا الرابط في Safari، اضغط زر المشاركة، ثم اختر «إضافة إلى الشاشة الرئيسية».</p>
          </div>
        </div>
      )}
    </>
  );
}
