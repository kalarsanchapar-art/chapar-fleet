import type { ReactNode } from 'react';

export interface Column<T> {
  key: string;
  header: string;
  align?: 'start' | 'center' | 'end';
  width?: string;
  className?: string;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  keyOf: (row: T) => string;
  onRowClick?: (row: T) => void;
  empty?: ReactNode;
  compact?: boolean;
}

export function DataTable<T>({
  columns,
  rows,
  keyOf,
  onRowClick,
  empty,
  compact = false,
}: DataTableProps<T>) {
  if (rows.length === 0) {
    if (empty) return <>{empty}</>;
    return (
      <div className="empty">
        <span className="muted small">داده‌ای برای نمایش وجود ندارد.</span>
      </div>
    );
  }

  return (
    <div className="table-wrap">
      <table className={['table', onRowClick ? 'table--clickable' : '', compact ? 'table--compact' : ''].filter(Boolean).join(' ')}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                style={{ width: column.width, textAlign: column.align ?? 'start' }}
                className={column.className}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={keyOf(row)} onClick={onRowClick ? () => onRowClick(row) : undefined}>
              {columns.map((column) => (
                <td
                  key={column.key}
                  style={{ textAlign: column.align ?? 'start' }}
                  className={column.className}
                >
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
