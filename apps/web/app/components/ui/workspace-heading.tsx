'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
export default function WorkspaceHeading({
  children,
  bell = false,
}: {
  children: ReactNode;
  bell?: boolean;
}) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => {
    setTarget(document.querySelector(bell ? '.workspace-bell-slot' : '.workspace-heading-slot'));
  }, [bell]);
  return target
    ? createPortal(bell ? children : <div className="workspace-heading">{children}</div>, target)
    : null;
}
