'use client';

import { useLayoutEffect, useRef } from 'react';

/** Measure the selected button in its own row, including RTL, wrapped and resized tabs. */
export function useTabMotion(value?: string) {
  const ref = useRef<HTMLDivElement>(null);
  const previous = useRef<string | undefined>(undefined);

  useLayoutEffect(() => {
    const list = ref.current;
    if (!list?.closest('.pharmacy-workspace-tabs, .vet-stock-tabs')) return;
    const buttons = Array.from(list.querySelectorAll<HTMLButtonElement>(':scope > button'));
    const index = buttons.findIndex((b) =>
      b.matches('[aria-selected="true"],[aria-pressed="true"]'),
    );
    const selected = buttons[index];
    if (!selected) return;
    const measure = () => {
      if (!selected.offsetWidth) return;
      list.style.setProperty('--tab-x', selected.offsetLeft + 'px');
      list.style.setProperty('--tab-y', selected.offsetTop + 'px');
      list.style.setProperty('--tab-w', selected.offsetWidth + 'px');
      list.style.setProperty('--tab-h', selected.offsetHeight + 'px');
      list.dataset.measured = 'true';
    };
    const old = buttons.findIndex((b) => b.id === previous.current);
    previous.current = selected.id;
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(list);
    buttons.forEach((button) => resize.observe(button));

    let slide: Animation | undefined;
    const panelId = selected.getAttribute('aria-controls');
    const panel = panelId && document.getElementById(panelId);
    if (
      panel &&
      old >= 0 &&
      old !== index &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      const direction = getComputedStyle(list).direction === 'rtl' ? -1 : 1;
      const distance = direction * Math.sign(index - old) * Math.min(52, panel.clientWidth * 0.08);
      slide = panel.animate(
        [
          { transform: 'translateX(' + distance + 'px)', opacity: 0.35 },
          { transform: 'translateX(0)', opacity: 1 },
        ],
        { duration: 240, easing: 'cubic-bezier(.22,.8,.25,1)' },
      );
    }
    return () => {
      resize.disconnect();
      slide?.cancel();
    };
  }, [value]);
  return ref;
}
