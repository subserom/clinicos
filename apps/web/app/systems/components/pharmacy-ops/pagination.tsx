import { ChevronRight, ChevronLeft } from 'lucide-react';
import { number } from '../shared';

export function PharmacyPagination({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}) {
  if (total <= pageSize) return null;
  const pages = Math.ceil(total / pageSize);
  const first = Math.max(0, Math.min(page - 1, pages - 3));
  return (
    <nav className="pharmacy-pagination" aria-label="صفحات النتائج">
      <p>
        عرض {number(page * pageSize + 1)}–{number(Math.min((page + 1) * pageSize, total))} من{' '}
        {number(total)}
      </p>
      <div className="actions compact">
        <button
          className="ui-button secondary"
          type="button"
          aria-label="السابق"
          disabled={page === 0}
          onClick={() => onChange(page - 1)}
        >
          <ChevronRight size={16} aria-hidden />
        </button>
        {Array.from({ length: Math.min(pages, 3) }, (_, i) => first + i).map((n) => (
          <button
            key={n}
            type="button"
            className="ui-button secondary"
            aria-current={n === page ? 'page' : undefined}
            aria-label={'صفحة ' + number(n + 1) + ' من ' + number(pages)}
            onClick={() => onChange(n)}
          >
            {number(n + 1)}
          </button>
        ))}
        <button
          className="ui-button secondary"
          type="button"
          aria-label="التالي"
          disabled={page + 1 >= pages}
          onClick={() => onChange(page + 1)}
        >
          <ChevronLeft size={16} aria-hidden />
        </button>
      </div>
    </nav>
  );
}
