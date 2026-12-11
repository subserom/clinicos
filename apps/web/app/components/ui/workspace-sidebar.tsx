'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import SidebarAccount, { type SidebarAccountProps } from './sidebar-account';

const minWidth = 76;
const defaultWidth = 220;
const maxWidth = 300;
const compactBelow = 170;
const clampWidth = (width: number) => Math.min(maxWidth, Math.max(minWidth, Math.round(width)));
const widthKey = 'clinicos_sidebar_width';

export default function WorkspaceSidebar({
  className,
  brand,
  identity,
  close,
  onClose,
  label,
  account,
  children,
}: {
  className: string;
  brand: ReactNode;
  identity: string;
  close?: ReactNode;
  onClose: () => void;
  label: string;
  account: SidebarAccountProps;
  children: ReactNode;
}) {
  const sidebar = useRef<HTMLElement>(null);
  const dismiss = useRef(onClose);
  const [modal, setModal] = useState(false);
  const [width, setWidth] = useState(defaultWidth);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{
    id: number;
    startX: number;
    startWidth: number;
    direction: number;
    width: number;
  } | null>(null);
  const compact = width < compactBelow;
  const navigationId = useId();
  const english = account.language === 'en';
  const resizeLabel = english ? 'Resize sidebar' : 'تغيير عرض القائمة';
  useEffect(() => {
    const saved = localStorage.getItem(widthKey);
    if (saved && Number.isFinite(Number(saved))) setWidth(clampWidth(Number(saved)));
    else if (localStorage.getItem('clinicos_sidebar_compact') === 'true') setWidth(minWidth);
    return () => {
      document.body.style.removeProperty('--workspace-user-sidebar-width');
    };
  }, []);
  useEffect(() => {
    document.body.style.setProperty('--workspace-user-sidebar-width', `${width}px`);
  }, [width]);
  function saveWidth(value: number) {
    const next = clampWidth(value);
    setWidth(next);
    localStorage.setItem(widthKey, String(next));
  }
  function finishDrag(pointerId: number) {
    if (!drag.current || drag.current.id !== pointerId) return;
    const next = drag.current.width;
    drag.current = null;
    setDragging(false);
    saveWidth(next);
  }
  const open = Boolean(close);
  useEffect(() => {
    dismiss.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const node = sidebar.current;
    if (!open || !node) {
      setModal(false);
      return;
    }
    const media = matchMedia('(max-width: 1149px)');
    const previousFocus = document.activeElement;
    const unlock = () => {
      for (const sibling of hidden) sibling.inert = false;
      hidden.length = 0;
    };
    const hidden: HTMLElement[] = [];
    const update = () => {
      unlock();
      setModal(media.matches);
      if (!media.matches) return;
      for (
        let current: HTMLElement | null = node;
        current?.parentElement && current !== document.body;
        current = current.parentElement
      ) {
        for (const sibling of current.parentElement.children) {
          if (
            sibling instanceof HTMLElement &&
            sibling !== current &&
            !sibling.inert &&
            !sibling.classList.contains('workspace-drawer-scrim')
          ) {
            sibling.inert = true;
            hidden.push(sibling);
          }
        }
      }
      node.querySelector<HTMLElement>('.workspace-drawer-close')?.focus();
    };
    const keyDown = (event: KeyboardEvent) => {
      if (!media.matches) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        dismiss.current();
      }
      if (event.key === 'Tab') {
        const controls = Array.from(
          node.querySelectorAll<HTMLElement>(
            'a[href],button:not(:disabled),select:not(:disabled),summary:first-of-type',
          ),
        ).filter((el) => el.getClientRects().length);
        const first = controls[0],
          last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first && last) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last && first) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    update();
    media.addEventListener('change', update);
    document.addEventListener('keydown', keyDown);
    return () => {
      unlock();
      media.removeEventListener('change', update);
      document.removeEventListener('keydown', keyDown);
      if (media.matches && previousFocus instanceof HTMLElement && previousFocus.isConnected)
        previousFocus.focus();
    };
  }, [open]);
  return (
    <aside
      ref={sidebar}
      className={`workspace-sidebar ${className}`}
      data-compact={compact || undefined}
      data-resizing={dragging || undefined}
      role={modal ? 'dialog' : undefined}
      aria-modal={modal || undefined}
      aria-label={modal ? label : undefined}
    >
      <header className="workspace-sidebar-heading clinic-sidebar-heading">
        {close}
        {brand}
        <b className="workspace-sidebar-name clinic-sidebar-name" title={identity}>
          {identity}
        </b>
      </header>
      <nav id={navigationId} className="workspace-sidebar-nav" aria-label={label}>
        {children}
        <SidebarAccount
          {...account}
          closeDrawer={onClose}
          onOpen={() => {
            if (compact && matchMedia('(min-width: 1150px)').matches) saveWidth(defaultWidth);
          }}
        />
      </nav>
      <div
        className="workspace-sidebar-resizer"
        role="separator"
        tabIndex={0}
        aria-label={resizeLabel}
        aria-controls={navigationId}
        aria-orientation="vertical"
        aria-valuemin={minWidth}
        aria-valuemax={maxWidth}
        aria-valuenow={width}
        title={resizeLabel}
        onPointerDown={(event) => {
          if (event.button !== 0 || drag.current) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = {
            id: event.pointerId,
            startX: event.clientX,
            startWidth: width,
            direction: getComputedStyle(event.currentTarget).direction === 'rtl' ? -1 : 1,
            width,
          };
          setDragging(true);
        }}
        onPointerMove={(event) => {
          const state = drag.current;
          if (!state || state.id !== event.pointerId) return;
          state.width = clampWidth(
            state.startWidth + (event.clientX - state.startX) * state.direction,
          );
          setWidth(state.width);
        }}
        onPointerUp={(event) => finishDrag(event.pointerId)}
        onPointerCancel={(event) => finishDrag(event.pointerId)}
        onLostPointerCapture={(event) => finishDrag(event.pointerId)}
        onKeyDown={(event) => {
          const direction = getComputedStyle(event.currentTarget).direction === 'rtl' ? -1 : 1;
          let next: number;
          if (event.key === 'Home') next = minWidth;
          else if (event.key === 'End') next = maxWidth;
          else if (event.key === 'ArrowLeft') next = width - 16 * direction;
          else if (event.key === 'ArrowRight') next = width + 16 * direction;
          else return;
          event.preventDefault();
          saveWidth(next);
        }}
      />
    </aside>
  );
}
