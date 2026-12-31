'use client';
import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

// Each active inventory pane owns its actions, but displays them beside the tabs.
export const InventoryActionTarget = createContext<HTMLDivElement | null>(null);
export function InventoryActions({ children }: { children: ReactNode }) {
  const target = useContext(InventoryActionTarget);
  return target ? createPortal(children, target) : null;
}
