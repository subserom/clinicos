'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import SidebarAccount, { type SidebarAccountProps } from './sidebar-account';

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
  const navigationId = useId();
  const english = account.language === 'en';
  const toggleLabel = compact
    ? english
      ? 'Expand navigation'
      : 'توسيع القائمة'
    : english
      ? 'Collapse navigation'
      : 'طيّ القائمة';
  useEffect(() => {
    setCompact(localStorage.getItem('clinicos_sidebar_compact') === 'true');
  }, []);
  function updateCompact(next: boolean) {
    setCompact(next);
    localStorage.setItem('clinicos_sidebar_compact', String(next));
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
        <button
          type="button"
          className="icon-button workspace-sidebar-toggle"
          aria-label={toggleLabel}
          title={toggleLabel}
          aria-controls={navigationId}
          aria-expanded={!compact}
          onClick={() => updateCompact(!compact)}
        >
          {compact ? (
            <PanelRightOpen size={18} aria-hidden="true" />
          ) : (
            <PanelRightClose size={18} aria-hidden="true" />
          )}
        </button>
      </header>
      <nav id={navigationId} className="workspace-sidebar-nav" aria-label={label}>
        {children}
        <SidebarAccount
          {...account}
          closeDrawer={onClose}
          onOpen={() => {
            if (compact && matchMedia('(min-width: 1150px)').matches) updateCompact(false);
          }}
        />
      </nav>
    </aside>
  );
}
