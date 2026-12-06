import type { ReactNode } from 'react';

export default function WorkspaceSidebar({
  className,
  brand,
  identity,
  close,
  label,
  children,
}: {
  className: string;
  brand: ReactNode;
  identity: string;
  close?: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <aside className={`workspace-sidebar ${className}`}>
      <header className="workspace-sidebar-heading clinic-sidebar-heading">
        {close}
        {brand}
        <b className="workspace-sidebar-name clinic-sidebar-name" title={identity}>
          {identity}
        </b>
      </header>
      <nav className="workspace-sidebar-nav" aria-label={label}>
        {children}
      </nav>
    </aside>
  );
}
