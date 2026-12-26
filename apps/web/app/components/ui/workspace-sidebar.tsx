'use client';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import SidebarAccount, { type SidebarAccountProps } from './sidebar-account';

const compactWidth = 76;
const expandedWidth = 220;
const snapDistance = 24;
const previousCompactThreshold = 170;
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
  const [compact, setCompact] = useState(false);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const dragFrame = useRef<number | undefined>(undefined);
  const drag = useRef<{
    id: number;
    startX: number;
    compact: boolean;
    direction: number;
  } | null>(null);
  const width = compact ? compactWidth : expandedWidth;
  const visibleWidth = dragWidth ?? width;
  const navigationId = useId();
  const english = account.language === 'en';
  const resizeLabel = english ? 'Resize sidebar' : 'تغيير عرض القائمة';
  useLayoutEffect(() => {
    const saved = localStorage.getItem(widthKey);
    if (saved && Number.isFinite(Number(saved)))
      setCompact(Number(saved) < previousCompactThreshold);
    else setCompact(localStorage.getItem('clinicos_sidebar_compact') === 'true');
    return () => {
      if (dragFrame.current !== undefined) cancelAnimationFrame(dragFrame.current);
      document.body.style.removeProperty('--workspace-user-sidebar-width');
    };
  }, []);
  useLayoutEffect(() => {
    document.body.style.setProperty('--workspace-user-sidebar-width', `${visibleWidth}px`);
  }, [visibleWidth]);
  function saveCompact(next: boolean) {
    setCompact(next);
    localStorage.setItem(widthKey, String(next ? compactWidth : expandedWidth));
  }
  function finishDrag(pointerId: number, clientX?: number) {
    const state = drag.current;
    if (!state || state.id !== pointerId) return;
    if (dragFrame.current !== undefined) cancelAnimationFrame(dragFrame.current);
    drag.current = null;
    setDragWidth(null);
    if (clientX === undefined) return;
    const distance = (clientX - state.startX) * state.direction;
    const distanceTowardsOtherSize = state.compact ? distance : -distance;
    if (distanceTowardsOtherSize >= snapDistance) saveCompact(!state.compact);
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
      data-resizing={dragWidth !== null || undefined}
      style={
        {
          '--workspace-sidebar-open':
            (visibleWidth - compactWidth) / (expandedWidth - compactWidth),
        } as CSSProperties
      }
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
            if (compact && matchMedia('(min-width: 1150px)').matches) saveCompact(false);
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
        aria-valuemin={compactWidth}
        aria-valuemax={expandedWidth}
        aria-valuenow={width}
        title={resizeLabel}
        onPointerDown={(event) => {
          if (event.button !== 0 || drag.current) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = {
            id: event.pointerId,
            startX: event.clientX,
            compact,
            direction: getComputedStyle(event.currentTarget).direction === 'rtl' ? -1 : 1,
          };
          setDragWidth(width);
        }}
        onPointerMove={(event) => {
          const state = drag.current;
          if (!state || state.id !== event.pointerId) return;
          const startWidth = state.compact ? compactWidth : expandedWidth;
          const distance = (event.clientX - state.startX) * state.direction;
          const next = Math.min(expandedWidth, Math.max(compactWidth, startWidth + distance));
          if (dragFrame.current !== undefined) cancelAnimationFrame(dragFrame.current);
          dragFrame.current = requestAnimationFrame(() => setDragWidth(next));
        }}
        onPointerUp={(event) => finishDrag(event.pointerId, event.clientX)}
        onPointerCancel={(event) => finishDrag(event.pointerId)}
        onLostPointerCapture={(event) => finishDrag(event.pointerId)}
        onKeyDown={(event) => {
          if (drag.current) return;
          const direction = getComputedStyle(event.currentTarget).direction === 'rtl' ? -1 : 1;
          let next: boolean;
          if (event.key === 'Home') next = true;
          else if (event.key === 'End') next = false;
          else if (event.key === 'ArrowLeft') next = direction === 1;
          else if (event.key === 'ArrowRight') next = direction === -1;
          else return;
          event.preventDefault();
          saveCompact(next);
        }}
      />
    </aside>
  );
}
