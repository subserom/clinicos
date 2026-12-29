import { Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

function normalize(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, 'ا')
    .replace(/[\u064b-\u065fـ]/g, '');
}

export default function WorkspaceSearch({ english }: { english: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ label: string; item: HTMLElement }[] | null>(null);
  const title = english ? 'Search' : 'بحث';
  function close() {
    setOpen(false);
    setResults(null);
  }
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) close();
    }
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  function search(value: string) {
    const term = normalize(value);
    input.current?.focus();
    if (!term) return setResults(null);
    const items = document.querySelectorAll<HTMLElement>(
      '.workspace-sidebar-nav > :is(button:enabled, a[href])',
    );
    setResults(
      Array.from(items).flatMap((item) => {
        const label =
          item.querySelector('.workspace-sidebar-label')?.textContent?.trim() || item.title;
        return item.getClientRects().length && normalize(label).includes(term)
          ? [{ label, item }]
          : [];
      }),
    );
  }
  return (
    <div
      className="bar-search"
      ref={root}
      dir={english ? 'ltr' : 'rtl'}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          close();
          requestAnimationFrame(() =>
            root.current?.querySelector<HTMLButtonElement>('.search-trigger')?.focus(),
          );
        }
      }}
    >
      <div className="search-pill" data-open={open}>
        <button
          type="button"
          className="search-trigger"
          hidden={open}
          aria-expanded={open}
          aria-label={title}
          title={title}
          onClick={() => {
            setOpen(true);
            search(query);
          }}
        >
          <Search size={16} />
        </button>
        {open && (
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              search(query);
            }}
          >
            <input
              autoFocus
              ref={input}
              value={query}
              aria-label={title}
              placeholder={english ? 'Search sections' : 'ابحث في الأقسام'}
              onChange={(event) => {
                setQuery(event.target.value);
                search(event.target.value);
              }}
            />
            <button
              type="submit"
              aria-label={title}
              onMouseDown={(event) => event.preventDefault()}
            >
              <Search size={16} />
            </button>
          </form>
        )}
      </div>
      {results && (
        <div className="search-matches" aria-live="polite">
          {!results.length && <span>{english ? 'No matching sections' : 'ماكو أقسام مطابقة'}</span>}
          {results.map(({ label, item }, index) => (
            <button
              key={index}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                close();
                setQuery('');
                item.click();
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
