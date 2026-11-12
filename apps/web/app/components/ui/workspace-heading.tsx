'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
export default function WorkspaceHeading({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<Element | null>(null);
  useEffect(() => {
    setTarget(document.querySelector('.workspace-heading-slot'));
  }, []);
  return target ? createPortal(<div className="workspace-heading">{children}</div>, target) : null;
}
