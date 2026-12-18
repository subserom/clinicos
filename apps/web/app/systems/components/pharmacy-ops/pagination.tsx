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
          disabled={page === 0}
          onClick={() => onChange(page - 1)}
        >
          السابق
        </button>
        <span>
          {number(page + 1)} / {number(pages)}
        </span>
        <button
          className="ui-button secondary"
          type="button"
          disabled={page + 1 >= pages}
          onClick={() => onChange(page + 1)}
        >
          التالي
        </button>
      </div>
    </nav>
  );
}
