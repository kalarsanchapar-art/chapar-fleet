/* ─────────────────────────────────────────────────────────────
   Export helpers — Excel (CSV/UTF-8, opens natively in Excel)
   and PDF (a print-ready RTL document rendered by the browser).
   ───────────────────────────────────────────────────────────── */

export function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function stamp(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours(),
  )}${pad(now.getMinutes())}`;
}

/** Excel-compatible spreadsheet: UTF-8 CSV with a BOM and quoted cells. */
export function exportToExcel(
  filename: string,
  headers: string[],
  rows: (string | number)[][],
): void {
  const escapeCell = (cell: string | number) => `"${String(cell ?? '').replace(/"/g, '""')}"`;
  const lines = [headers, ...rows].map((row) => row.map(escapeCell).join(','));
  const csv = `\uFEFF${lines.join('\r\n')}`;
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `${filename}-${stamp()}.csv`);
}

export interface ReportBrand {
  name: string;
  subtitle: string;
  logo: string;
}

let reportBrand: ReportBrand = {
  name: 'سامانه پایش ناوگان',
  subtitle: 'مدیریت بازرسی خودروها — گزارش رسمی',
  logo: 'چ',
};

/** برند گزارش‌های چاپی از تنظیمات سامانه تعیین می‌شود. */
export function setReportBrand(next: Partial<ReportBrand>): void {
  reportBrand = { ...reportBrand, ...next };
}

export interface PrintReportOptions {
  title: string;
  subtitle?: string;
  meta?: string[];
  summary?: { label: string; value: string }[];
  tableHead: string[];
  tableRows: string[][];
  footerNote?: string;
}

const PRINT_STYLES = `
  @page { size: A4 landscape; margin: 12mm; }
  * { box-sizing: border-box; }
  body {
    font-family: 'Vazirmatn', Tahoma, 'Segoe UI', sans-serif;
    direction: rtl;
    color: #0f1c2e;
    margin: 0;
    padding: 0;
    font-size: 11pt;
  }
  .brand { display: flex; align-items: center; justify-content: space-between;
    border-bottom: 2px solid #0e2b4d; padding-bottom: 10px; margin-bottom: 14px; }
  .brand__name { font-size: 15pt; font-weight: 800; color: #0e2b4d; }
  .brand__sub { font-size: 9pt; color: #5a6b80; margin-top: 2px; }
  .brand__logo { width: 42px; height: 42px; border-radius: 10px; background: #0e2b4d;
    color: #fff; display: flex; align-items: center; justify-content: center;
    font-weight: 800; font-size: 16pt; object-fit: contain; }
  h1 { font-size: 14pt; margin: 0 0 4px; color: #0e2b4d; }
  .subtitle { font-size: 10pt; color: #5a6b80; margin-bottom: 12px; }
  .meta { display: flex; flex-wrap: wrap; gap: 6px 18px; font-size: 9pt; color: #26374d;
    background: #f4f7fb; border: 1px solid #e3e9f1; border-radius: 8px; padding: 8px 12px; margin-bottom: 12px; }
  .summary { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 14px; }
  .summary__item { border: 1px solid #e3e9f1; border-radius: 8px; padding: 6px 12px; min-width: 120px; }
  .summary__label { font-size: 8pt; color: #5a6b80; }
  .summary__value { font-size: 12pt; font-weight: 700; color: #133a66; }
  table { width: 100%; border-collapse: collapse; font-size: 9pt; }
  thead th { background: #0e2b4d; color: #fff; font-weight: 600; padding: 7px 8px; text-align: right;
    border: 1px solid #0e2b4d; white-space: nowrap; }
  tbody td { padding: 6px 8px; border: 1px solid #dfe6ef; text-align: right; vertical-align: top; }
  tbody tr:nth-child(even) td { background: #f7fafd; }
  .footer { margin-top: 16px; font-size: 8pt; color: #7b8a9c; display: flex;
    justify-content: space-between; border-top: 1px solid #e3e9f1; padding-top: 8px; }
  .note { margin-top: 10px; font-size: 8.5pt; color: #5a6b80; }
`;

/**
 * Renders an RTL report into an off-screen iframe and opens the print
 * dialog, so the user can save it as PDF. Works inside web views where
 * window.open() would be blocked.
 */
export function printReport(options: PrintReportOptions): void {
  const { title, subtitle, meta = [], summary = [], tableHead, tableRows, footerNote } = options;

  const head = tableHead.map((cell) => `<th>${escapeHtml(cell)}</th>`).join('');
  const body = tableRows
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${escapeHtml(String(cell ?? '—'))}</td>`).join('')}</tr>`,
    )
    .join('');

  const html = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;700&display=swap" rel="stylesheet" />
  <style>${PRINT_STYLES}</style>
</head>
<body>
  <div class="brand">
    <div>
      <div class="brand__name">${escapeHtml(reportBrand.name)}</div>
      <div class="brand__sub">${escapeHtml(reportBrand.subtitle)}</div>
    </div>
    ${
      reportBrand.logo.startsWith('data:')
        ? `<img src="${reportBrand.logo}" class="brand__logo" alt="" />`
        : `<div class="brand__logo">${escapeHtml(reportBrand.logo)}</div>`
    }
  </div>
  <h1>${escapeHtml(title)}</h1>
  ${subtitle ? `<div class="subtitle">${escapeHtml(subtitle)}</div>` : ''}
  ${
    meta.length
      ? `<div class="meta">${meta
          .map((item) => `<span>${escapeHtml(item)}</span>`)
          .join('')}</div>`
      : ''
  }
  ${
    summary.length
      ? `<div class="summary">${summary
          .map(
            (item) =>
              `<div class="summary__item"><div class="summary__label">${escapeHtml(
                item.label,
              )}</div><div class="summary__value">${escapeHtml(item.value)}</div></div>`,
          )
          .join('')}</div>`
      : ''
  }
  <table>
    <thead><tr>${head}</tr></thead>
    <tbody>${body}</tbody>
  </table>
  ${footerNote ? `<div class="note">${escapeHtml(footerNote)}</div>` : ''}
  <div class="footer">
    <span>${escapeHtml(reportBrand.name)}</span>
    <span>${new Date().toLocaleString('fa-IR')}</span>
  </div>
</body>
</html>`;

  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.position = 'fixed';
  frame.style.right = '-10000px';
  frame.style.bottom = '0';
  frame.style.width = '900px';
  frame.style.height = '1200px';
  frame.style.border = '0';
  document.body.appendChild(frame);

  const doc = frame.contentDocument || frame.contentWindow?.document;
  if (!doc || !frame.contentWindow) {
    document.body.removeChild(frame);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const triggerPrint = () => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } catch {
      /* the browser may refuse programmatic printing */
    }
    window.setTimeout(() => {
      if (frame.parentNode) frame.parentNode.removeChild(frame);
    }, 1500);
  };

  window.setTimeout(triggerPrint, 450);
}
