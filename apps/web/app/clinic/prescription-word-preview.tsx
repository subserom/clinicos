'use client';
import { useEffect, useRef } from 'react';

export default function PrescriptionWordPreview({
  file,
  onRendered,
}: {
  file: string;
  onRendered: (file: string, rendered: boolean) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const shadow = element.shadowRoot ?? element.attachShadow({ mode: 'open' });
    const styles = document.createElement('div');
    const pages = document.createElement('div');
    const layout = document.createElement('style');
    layout.textContent = `
      :host { display: block; color: #111; font: initial; text-align: initial; }
      @media print {
        section.docx {
          display: block;
          min-height: 0 !important;
          max-width: 100%;
          overflow: visible;
          margin: 0 !important;
          box-shadow: none !important;
        }
        section.docx + section.docx { break-before: page; }
      }
    `;
    shadow.replaceChildren(styles, layout, pages);
    let active = true;
    void (async () => {
      try {
        const { renderAsync } = await import('docx-preview');
        const bytes = Uint8Array.from(atob(file), (byte) => byte.charCodeAt(0));
        await renderAsync(bytes, pages, styles, {
          inWrapper: false,
          renderAltChunks: false,
          useBase64URL: true,
        });
        await Promise.allSettled(
          Array.from(pages.querySelectorAll('img'), (image) => image.decode()),
        );
        if (active) onRendered(file, true);
      } catch {
        if (active) onRendered(file, false);
      }
    })();
    return () => {
      active = false;
      shadow.replaceChildren();
    };
  }, [file, onRendered]);
  return <div ref={container} />;
}
