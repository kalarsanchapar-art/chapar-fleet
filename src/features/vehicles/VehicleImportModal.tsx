import { useState, type ChangeEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Field, Input, Select, Textarea } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { api } from '../../lib/api';
import {
  analyzeVehicleWorkbook,
  readVehicleWorkbook,
  type ParsedExcelWorkbook,
  type VehicleImportAnalysis,
  type VehicleImportClarificationField,
  type VehicleImportClarifications,
  type VehicleImportPreview,
  type VehicleImportResult,
} from '../../lib/vehicle-xlsx-import';
import { toFaDigits } from '../../lib/digits';

interface VehicleImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (result: VehicleImportResult) => Promise<void>;
}

interface ImportModalState {
  workbook: ParsedExcelWorkbook | null;
  analysis: VehicleImportAnalysis | null;
  clarifications: VehicleImportClarifications;
  fileName: string;
  preview: VehicleImportPreview | null;
  auditReason: string;
  currentPassword: string;
  error: string;
}

const ACTION_LABELS: Record<string, string> = {
  create: 'خودرو جدید',
  reuse: 'خودروی تکراری در فایل',
  existing: 'خودروی موجود',
  archived: 'خودروی بایگانی‌شده',
  blocked: 'ثبت خودرو مسدود',
  ambiguous: 'پلاک مبهم',
  duplicate: 'بازرسی تکراری',
  none: 'بدون سابقه بازرسی',
};

const ACTION_TONES: Record<string, string> = {
  create: 'badge--ok',
  reuse: 'badge--neutral',
  existing: 'badge--info',
  archived: 'badge--warn',
  blocked: 'badge--danger',
  ambiguous: 'badge--danger',
  duplicate: 'badge--warn',
  none: 'badge--neutral',
};

const SHEET_ROLE_LABELS = {
  vehicles: 'اطلاعات خودرو',
  inspections: 'سوابق بازرسی',
  combined: 'خودرو و بازرسی',
  ignored: 'بدون ستون مرتبط',
} as const;

const SUMMARY_ITEMS: { key: keyof VehicleImportPreview['summary']; label: string }[] = [
  { key: 'totalRows', label: 'ردیف‌ها' },
  { key: 'newVehicles', label: 'خودروهای جدید' },
  { key: 'matchedVehicles', label: 'خودروهای تطبیق‌یافته' },
  { key: 'newInspections', label: 'سوابق جدید' },
  { key: 'duplicateInspections', label: 'بازرسی تکراری' },
  { key: 'blockedInspections', label: 'بازرسی مسدود' },
  { key: 'blockedVehicles', label: 'خودرو مسدود' },
  { key: 'discrepancies', label: 'ردیف دارای مغایرت' },
];

function emptyState(): ImportModalState {
  return {
    workbook: null,
    analysis: null,
    clarifications: {},
    fileName: '',
    preview: null,
    auditReason: '',
    currentPassword: '',
    error: '',
  };
}

export function VehicleImportModal({ open, onClose, onImported }: VehicleImportModalProps) {
  const [state, setState] = useState<ImportModalState>(emptyState);
  const [busy, setBusy] = useState(false);

  const reset = () => setState(emptyState());
  const close = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setState({ ...emptyState(), fileName: file.name });
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (!['xls', 'xlsx'].includes(extension || '')) {
      setState((previous) => ({ ...previous, error: 'فقط فایل‌های XLS و XLSX پشتیبانی می‌شوند.' }));
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setState((previous) => ({ ...previous, error: 'حجم فایل باید حداکثر ۱۵ مگابایت باشد.' }));
      return;
    }

    setBusy(true);
    try {
      const workbook = await readVehicleWorkbook(file);
      if (!workbook.sheets.length) throw new Error('فایل هیچ worksheet قابل خواندنی ندارد.');
      setState({
        ...emptyState(),
        workbook,
        analysis: analyzeVehicleWorkbook(workbook),
        fileName: file.name,
      });
    } catch (error) {
      setState((previous) => ({
        ...previous,
        error: error instanceof Error ? error.message : 'خواندن فایل اکسل انجام نشد.',
      }));
    } finally {
      setBusy(false);
    }
  };

  const clarify = (sheetName: string, field: VehicleImportClarificationField, rawValue: string) => {
    const column = rawValue === '' ? undefined : Number(rawValue);
    setState((previous) => {
      if (!previous.workbook) return previous;
      const sheetClarifications = { ...(previous.clarifications[sheetName] || {}) };
      if (column === undefined) delete sheetClarifications[field];
      else sheetClarifications[field] = column;
      const clarifications = { ...previous.clarifications, [sheetName]: sheetClarifications };
      return {
        ...previous,
        clarifications,
        analysis: analyzeVehicleWorkbook(previous.workbook, clarifications),
        preview: null,
        error: '',
      };
    });
  };

  const makePreview = async () => {
    if (!state.analysis || !state.fileName) return;
    try {
      if (state.analysis.ambiguities.length) throw new Error('برای ادامه، فقط موارد مبهم مشخص‌شده را روشن کنید.');
      const rows = state.analysis.candidates;
      if (rows.length === 0) throw new Error('از هیچ‌یک از برگه‌ها ردیف قابل‌درون‌ریزی تشخیص داده نشد.');
      if (rows.length > 1000) throw new Error('حداکثر ۱۰۰۰ رکورد خودرو و بازرسی در هر درون‌ریزی مجاز است.');
      setBusy(true);
      setState((previous) => ({ ...previous, error: '', preview: null }));
      const response = await api.previewVehicleImport(state.fileName, rows);
      setState((previous) => ({ ...previous, preview: response.preview, error: '' }));
    } catch (error) {
      setState((previous) => ({
        ...previous,
        error: error instanceof Error ? error.message : 'ساخت پیش‌نمایش انجام نشد.',
      }));
    } finally {
      setBusy(false);
    }
  };

  const confirmImport = async () => {
    if (!state.preview) return;
    setBusy(true);
    setState((previous) => ({ ...previous, error: '' }));
    try {
      const response = await api.confirmVehicleImport(
        state.preview.importId,
        state.currentPassword,
        state.auditReason,
      );
      await onImported(response.result);
      reset();
      onClose();
    } catch (error) {
      setState((previous) => ({
        ...previous,
        error: error instanceof Error ? error.message : 'تأیید درون‌ریزی انجام نشد.',
      }));
    } finally {
      setBusy(false);
    }
  };

  const canConfirm = Boolean(
    state.preview &&
      state.preview.summary.newVehicles + state.preview.summary.newInspections > 0 &&
      state.auditReason.trim().length >= 3 &&
      state.currentPassword,
  );

  return (
    <Modal
      open={open}
      title="درون‌ریزی امن از اکسل"
      subtitle="همه برگه‌ها و ستون‌ها خودکار بررسی می‌شوند؛ تا تأیید مدیر اصلی هیچ داده‌ای در دیتابیس تغییر نمی‌کند."
      onClose={close}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={busy}>انصراف</Button>
          {state.preview ? (
            <>
              <Button variant="outline" onClick={() => setState((previous) => ({ ...previous, preview: null }))} disabled={busy}>
                بازگشت به تشخیص
              </Button>
              <Button variant="primary" icon="check" onClick={confirmImport} disabled={busy || !canConfirm}>
                {busy ? 'در حال ثبت…' : 'تأیید نهایی مدیر اصلی'}
              </Button>
            </>
          ) : (
            <Button
              variant="primary"
              icon="refresh"
              onClick={makePreview}
              disabled={busy || !state.analysis || state.analysis.ambiguities.length > 0}
            >
              {busy ? 'در حال آماده‌سازی…' : 'تطبیق و پیش‌نمایش همه برگه‌ها'}
            </Button>
          )}
        </>
      }
    >
      <div className="vehicle-import">
        <div className="notice notice--warn">
          خودروهای موجود هرگز با فایل بازنویسی نمی‌شوند. سابقه‌های قبلی حذف یا ویرایش نمی‌شوند؛ مغایرت‌ها گزارش می‌شوند و فقط سوابق جدید و غیرتکراری پس از تأیید افزوده خواهند شد.
        </div>

        <Field label="انتخاب فایل اکسل" hint="فرمت XLS یا XLSX، حداکثر ۱۵ مگابایت؛ همه برگه‌ها به‌طور خودکار تحلیل می‌شوند.">
          <Input type="file" accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={chooseFile} disabled={busy} />
        </Field>

        {state.analysis ? (
          <>
            <div className="notice notice--info">
              فایل «{state.fileName}»: {toFaDigits(state.analysis.sheets.length)} برگه بررسی شد؛ {toFaDigits(state.analysis.candidates.length)} ردیف خودرو/بازرسی شناسایی شد و {toFaDigits(state.analysis.candidates.filter((item) => item.inspection?.inspectedAt).length)} تاریخ بازرسی استخراج شد.
            </div>

            <div className="vehicle-import__sheets">
              <h3 className="vehicle-import__heading">گزارش تشخیص خودکار برگه‌ها</h3>
              {state.analysis.sheets.map((sheet) => (
                <div className="vehicle-import__sheet" key={sheet.name}>
                  <div>
                    <strong>{sheet.name}</strong>
                    <span className="small muted">{sheet.headerRow === null ? ' · سرستون مرتبط پیدا نشد' : ` · سرستون ردیف ${toFaDigits(sheet.headerRow + 1)}`}</span>
                  </div>
                  <div className="small muted">
                    {SHEET_ROLE_LABELS[sheet.role]} · {toFaDigits(sheet.dataRows)} ردیف داده · {toFaDigits(sheet.candidateRows)} ردیف شناسایی‌شده · {toFaDigits(sheet.inspectionDates)} سابقه بازرسی
                  </div>
                  {sheet.detectedFields.length ? <div className="tiny muted">ستون‌های تشخیص‌داده‌شده: {sheet.detectedFields.join('، ')}</div> : null}
                </div>
              ))}
            </div>

            {state.analysis.ambiguities.length ? (
              <div className="vehicle-import__clarifications">
                <div className="notice notice--warn">
                  ساختار فایل فقط در موارد زیر روشن نیست. برای ادامه، فقط ستون خواسته‌شده را در همان برگه مشخص کنید؛ بقیه ستون‌ها و برگه‌ها خودکار پردازش می‌شوند.
                </div>
                {state.analysis.ambiguities.map((ambiguity) => {
                  const value = state.clarifications[ambiguity.sheetName]?.[ambiguity.field];
                  return (
                    <Field key={ambiguity.id} label={`${ambiguity.sheetName} — ${ambiguity.field === 'plate' ? 'ستون پلاک کامل' : 'ستون تاریخ بازرسی'}`} hint={ambiguity.message}>
                      <Select value={value === undefined ? '' : String(value)} onChange={(event) => clarify(ambiguity.sheetName, ambiguity.field, event.target.value)} disabled={busy}>
                        <option value="">انتخاب ستون مرتبط</option>
                        {ambiguity.options.map((option) => (
                          <option key={option.column} value={option.column}>{toFaDigits(option.label)}</option>
                        ))}
                      </Select>
                    </Field>
                  );
                })}
              </div>
            ) : null}
          </>
        ) : null}

        {state.error ? <div className="notice notice--danger" role="alert">{state.error}</div> : null}

        {state.preview ? (
          <>
            <div className="vehicle-import__summary">
              {SUMMARY_ITEMS.map((item) => (
                <div className="vehicle-import__stat" key={item.key}>
                  <span>{item.label}</span>
                  <strong>{toFaDigits(state.preview!.summary[item.key])}</strong>
                </div>
              ))}
            </div>
            <div className="small muted">پیش‌نمایش برای ۱۵ دقیقه معتبر است و در {toFaDigits(new Date(state.preview.expiresAt).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }))} منقضی می‌شود.</div>
            <div className="table-wrap scroll-y vehicle-import__table-wrap">
              <table className="table table--compact">
                <thead>
                  <tr><th>ردیف / برگه</th><th>پلاک / راننده</th><th>خودرو</th><th>بازرسی</th><th>مغایرت‌ها و خطاها</th></tr>
                </thead>
                <tbody>
                  {state.preview.rows.map((row) => (
                    <tr key={`${row.source || ''}-${row.rowNumber}-${row.plate}`}>
                      <td className="num">
                        {toFaDigits(row.rowNumber)}
                        {row.source ? <div className="tiny muted">{row.source}</div> : null}
                      </td>
                      <td>
                        <div className="table__cell-strong">{row.plate}</div>
                        <div className="tiny muted">{row.driverName || 'راننده ثبت نشده'}</div>
                      </td>
                      <td><span className={`badge ${ACTION_TONES[row.vehicleAction] || 'badge--neutral'}`}>{ACTION_LABELS[row.vehicleAction] || row.vehicleAction}</span></td>
                      <td>
                        <span className={`badge ${ACTION_TONES[row.inspectionAction] || 'badge--neutral'}`}>{ACTION_LABELS[row.inspectionAction] || row.inspectionAction}</span>
                        {row.inspectionAt ? <div className="tiny muted" style={{ marginTop: 4 }}>{toFaDigits(new Date(row.inspectionAt).toLocaleString('fa-IR'))}</div> : null}
                        {row.inspectionSummary ? <div className="tiny muted" style={{ marginTop: 4 }}>{row.inspectionSummary}</div> : null}
                      </td>
                      <td className="vehicle-import__issues">
                        {row.errors.map((issue, index) => <div className="text-danger" key={`e-${index}`}>{issue}</div>)}
                        {row.warnings.map((issue, index) => <div className="text-warn" key={`w-${index}`}>{issue}</div>)}
                        {!row.errors.length && !row.warnings.length ? <span className="muted">—</span> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="notice notice--info">ردیف‌های مسدود، ناقص یا تکراری از ثبت کنار گذاشته می‌شوند. پیش از تأیید، همه خطاها و مغایرت‌های نمایش‌داده‌شده را بررسی کنید.</div>
            <div className="form-grid">
              <Field label="دلیل تأیید درون‌ریزی" required hint="این دلیل در گزارش ممیزی ثبت می‌شود.">
                <Textarea value={state.auditReason} onChange={(event) => setState((previous) => ({ ...previous, auditReason: event.target.value }))} maxLength={2000} placeholder="منبع فایل، دوره سوابق یا مجوز انجام درون‌ریزی را بنویسید." disabled={busy} />
              </Field>
              <Field label="گذرواژه فعلی مدیر اصلی" required hint="برای تأیید هویت مجدداً بررسی می‌شود.">
                <Input type="password" autoComplete="current-password" value={state.currentPassword} onChange={(event) => setState((previous) => ({ ...previous, currentPassword: event.target.value }))} maxLength={128} disabled={busy} />
              </Field>
            </div>
            {!state.preview.summary.newVehicles && !state.preview.summary.newInspections ? (
              <div className="notice notice--warn">هیچ رکورد جدیدی برای ثبت وجود ندارد؛ داده‌های تکراری یا مسدود تغییری نمی‌کنند.</div>
            ) : null}
          </>
        ) : null}
      </div>
    </Modal>
  );
}
