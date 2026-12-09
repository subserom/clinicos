'use client';

import { useId, useState, type ReactNode } from 'react';

export default function SettingsTabs({
  label,
  tabs,
}: {
  label: string;
  tabs: { id: string; label: string; content: ReactNode }[];
}) {
  const prefix = useId();
  const [selected, setSelected] = useState('');
  const active = tabs.find((tab) => tab.id === selected)?.id ?? tabs[0]?.id;
  return (
    <>
      <div className="workspace-settings-tabs" role="tablist" aria-label={label}>
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            id={`${prefix}-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-controls={`${prefix}-panel-${tab.id}`}
            aria-selected={tab.id === active}
            tabIndex={tab.id === active ? 0 : -1}
            onClick={() => setSelected(tab.id)}
            onKeyDown={(event) => {
              const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
              const offset = event.key === (rtl ? 'ArrowLeft' : 'ArrowRight') ? 1 : -1;
              let next: number;
              switch (event.key) {
                case 'ArrowLeft':
                case 'ArrowRight':
                  next = (index + offset + tabs.length) % tabs.length;
                  break;
                case 'Home':
                  next = 0;
                  break;
                case 'End':
                  next = tabs.length - 1;
                  break;
                default:
                  return;
              }
              event.preventDefault();
              const id = tabs[next].id;
              setSelected(id);
              document.getElementById(`${prefix}-tab-${id}`)?.focus();
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${prefix}-panel-${tab.id}`}
          aria-labelledby={`${prefix}-tab-${tab.id}`}
          hidden={tab.id !== active}
        >
          {tab.content}
        </div>
      ))}
    </>
  );
}
