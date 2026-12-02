import { Icon } from './Icon';
import { toFaDigits } from '../../lib/digits';

function pageWindow(page: number, pageCount: number): number[] {
  const start = Math.max(1, Math.min(page - 2, pageCount - 4));
  const end = Math.min(pageCount, start + 4);
  const list: number[] = [];
  for (let current = start; current <= end; current += 1) list.push(current);
  return list;
}

export function Pagination({
  page,
  pageCount,
  total,
  pageSize,
  onPageChange,
  unit = 'مورد',
}: {
  page: number;
  pageCount: number;
  total: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  unit?: string;
}) {
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div className="pagination">
      <span>
        نمایش {toFaDigits(from)} تا {toFaDigits(to)} از {toFaDigits(total)} {unit}
      </span>
      {pageCount > 1 ? (
        <div className="pagination__pages">
          <button
            type="button"
            className="pagination__btn"
            onClick={() => onPageChange(Math.max(1, page - 1))}
            disabled={page === 1}
            aria-label="صفحه قبل"
          >
            <Icon name="chevron-right" size={15} />
          </button>
          {pageWindow(page, pageCount).map((item) => (
            <button
              key={item}
              type="button"
              className={['pagination__btn', item === page ? 'pagination__btn--active' : '']
                .filter(Boolean)
                .join(' ')}
              onClick={() => onPageChange(item)}
            >
              {toFaDigits(item)}
            </button>
          ))}
          <button
            type="button"
            className="pagination__btn"
            onClick={() => onPageChange(Math.min(pageCount, page + 1))}
            disabled={page === pageCount}
            aria-label="صفحه بعد"
          >
            <Icon name="chevron-left" size={15} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
