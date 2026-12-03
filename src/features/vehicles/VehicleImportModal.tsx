import { useState, type ChangeEvent } from 'react';
import { Button } from '../../components/ui/Button';
import { Field, Input, Select, Textarea } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { api } from '../../lib/api';
import {
  analyzeVehicleWorkbook,
  formatVehicleImportPlate,
  parseVehicleImportPlateText,
  readVehicleWorkbook,
  type ParsedExcelWorkbook,
  type VehicleImportAnalysis,
  type VehicleImportCandidate,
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
  candidates: VehicleImportCandidate[];
  clarifications: VehicleImportClarifications;
  fileName: string;
  preview: VehicleImportPreview | null;
  editingCandidateId: string;
  hasUnsavedChanges: boolean;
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
  unknown: 'خودروی ناشناخته؛ بدون ساخت',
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
  unknown: 'badge--danger',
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
  { key: 'totalRows', label: 'کل ردیف‌ها' },
  { key: 'importableRows', label: 'قابل ثبت' },
  { key: 'newVehicles', label: 'خودروی جدید' },
  { key: 'matchedVehicles', label: 'خودروهای موجود' },
  { key: 'unknownPlates', label: 'پلاک‌های ناشناخته' },
  { key: 'newInspections', label: 'سوابق جدید' },
  { key: 'duplicateInspections', label: 'سوابق تکراری' },
  { key: 'invalidDates', label: 'تاریخ نامعتبر' },
  { key: 'invalidShifts', label: 'شیفت نامعتبر' },
  { key: 'incompleteRecordingRanges', label: 'بازه ضبط ناقص' },
  { key: 'unknownEquipment', label: 'تجهیزات نامشخص' },
  { key: 'manualReview', label: 'نیازمند بررسی دستی' },
  { key: 'blockedInspections', label: 'بازرسی مسدود' },
  { key: 'blockedVehicles', label: 'خودروهای مسدود' },
  { key: 'discrepancies', label: 'ردیف‌های مغایر' },
];

const EQUIPMENT_OPTIONS = [
  { value: 'ok', label: 'سالم' },
  { value: 'faulty', label: 'معیوب' },
  { value: 'missing', label: 'مفقود' },
  { value: 'na', label: 'نامشخص' },
] as const;

const STATUS_LABELS: Record<string, string> = Object.fromEntries(EQUIPMENT_OPTIONS.map((item) => [item.value, item.label]));

function emptyState(): ImportModalState {
  return {
    workbook: null,
    analysis: null,
    candidates: [],
    clarifications: {},
    fileName: '',
    preview: null,
    editingCandidateId: '',
    hasUnsavedChanges: false,
    auditReason: '',
    currentPassword: '',
    error: '',
  };
}

function localDateTimeValue(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function statusLabel(value: string): string {
  return STATUS_LABELS[value] || 'نامشخص';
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
      const analysis = analyzeVehicleWorkbook(workbook);
      setState({
        ...emptyState(),
        workbook,
        analysis,
        candidates: analysis.candidates,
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
      const analysis = analyzeVehicleWorkbook(previous.workbook, clarifications);
      return {
        ...previous,
        clarifications,
        analysis,
        candidates: analysis.candidates,
        preview: null,
        hasUnsavedChanges: false,
        error: '',
      };
    });
  };

  const updateCandidate = (candidateId: string, update: (candidate: VehicleImportCandidate) => VehicleImportCandidate) => {
    setState((previous) => ({
      ...previous,
      candidates: previous.candidates.map((candidate) => candidate.candidateId === candidateId ? update(candidate) : candidate),
      hasUnsavedChanges: true,
    }));
  };

  const updateInspection = (candidateId: string, update: (inspection: NonNullable<VehicleImportCandidate['inspection']>) => NonNullable<VehicleImportCandidate['inspection']>) => {
    updateCandidate(candidateId, (candidate) => {
      if (!candidate.inspection) return candidate;
      const inspection = update(candidate.inspection);
      const warnings = candidate.warnings.filter((message) => !message.startsWith('وضعیت یک یا چند تجهیز'));
      if ((['camera', 'gps', 'fireExtinguisher', 'lights'] as const).some((key) => inspection[key] === 'na')) {
        warnings.push('وضعیت یک یا چند تجهیز خالی یا نامشخص است؛ مقدار «نامشخص» ثبت می‌شود.');
      }
      return { ...candidate, inspection, inspectionErrors: [], warnings };
    });
  };

  const addInspection = (candidateId: string) => {
    updateCandidate(candidateId, (candidate) => ({
      ...candidate,
      inspection: {
        inspectedAt: '', camera: 'na', gps: 'na', fireExtinguisher: 'na', lights: 'na', result: '', shift: '',
        recordingStart: '', recordingStartTime: '', recordingEnd: '', recordingEndTime: '',
        inspectorName: '', type: 'regular', reason: '', notes: '',
      },
      inspectionErrors: [],
    }));
  };

  const makePreview = async () => {
    if (!state.analysis || !state.fileName) return;
    try {
      if (state.analysis.ambiguities.length) throw new Error('برای ادامه، فقط موارد مبهم مشخص‌شده را روشن کنید.');
      const rows = state.candidates;
      if (rows.length === 0) throw new Error('از هیچ‌یک از برگه‌ها ردیف قابل‌درون‌ریزی تشخیص داده نشد.');
      if (rows.length > 1000) throw new Error('حداکثر ۱۰۰۰ رکورد خودرو و بازرسی در هر درون‌ریزی مجاز است.');
      setBusy(true);
      setState((previous) => ({ ...previous, error: '', preview: null }));
      const response = await api.previewVehicleImport(state.fileName, rows);
      setState((previous) => ({ ...previous, preview: response.preview, hasUnsavedChanges: false, error: '' }));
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
    if (!state.preview || state.hasUnsavedChanges) return;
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

  const selectedCandidate = state.candidates.find((candidate) => candidate.candidateId === state.editingCandidateId) || null;
  const canConfirm = Boolean(
    state.preview && !state.hasUnsavedChanges &&
      state.preview.summary.newInspections > 0 &&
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
          پلاک خودروهای موجود با چهار جزء دقیق تطبیق داده می‌شود؛ خودروی جدید با پلاک کامل، نام راننده و شماره اموال دوربین ثبت می‌شود. اگر مالک خالی باشد، نام راننده به‌عنوان مالک استفاده می‌شود؛ سابقه و مشخصات خودروهای موجود بازنویسی نمی‌شوند.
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

            {state.editingCandidateId ? (
              <section className="vehicle-import__clarifications">
                <h3 className="vehicle-import__heading">اصلاح ردیف پیش از ثبت</h3>
                {selectedCandidate ? (
                  <>
                    <div className="notice notice--info">مشخصات خودروهای موجود فقط‌خواندنی است؛ ردیف‌های خودروهای جدید با اطلاعات فایل ثبت می‌شوند. اصلاحات زیر روی ردیف بازرسی اعمال می‌شود. پس از ویرایش، پیش‌نمایش را دوباره بسازید.</div>
                    <div className="form-grid">
                      <Field label="پلاک برای تطبیق دقیق" hint="برای خودروهای جدید، پلاک کامل و شماره اموال دوربین را در فایل وارد کنید.">
                        <Input value={formatVehicleImportPlate(selectedCandidate.plate)} onChange={(event) => {
                          const plate = parseVehicleImportPlateText(event.target.value);
                          updateCandidate(selectedCandidate.candidateId || '', (candidate) => ({
                            ...candidate,
                            plate,
                            vehicleErrors: plate
                              ? candidate.vehicleErrors.filter((message) => !message.includes('پلاک'))
                              : ['پلاک از متن اصلاح‌شده قابل تشخیص نیست.'],
                          }));
                        }} />
                      </Field>
                      {selectedCandidate.inspection ? (
                        <>
                          <Field label="تاریخ و ساعت بازرسی"><Input type="datetime-local" value={localDateTimeValue(selectedCandidate.inspection.inspectedAt)} onChange={(event) => {
                            const parsed = event.target.value ? new Date(event.target.value) : null;
                            updateInspection(selectedCandidate.candidateId || '', (inspection) => ({
                              ...inspection,
                              inspectedAt: parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : '',
                            }));
                          }} /></Field>
                          <Field label="شیفت"><Select value={selectedCandidate.inspection.shift} onChange={(event) => updateInspection(selectedCandidate.candidateId || '', (inspection) => ({ ...inspection, shift: event.target.value }))}>
                            <option value="">نامشخص</option><option value="A">A</option><option value="B">B</option><option value="C">C</option>
                          </Select></Field>
                          <Field label="تاریخ شروع ضبط"><Input type="date" value={selectedCandidate.inspection.recordingStart} onChange={(event) => updateInspection(selectedCandidate.candidateId || '', (inspection) => ({ ...inspection, recordingStart: event.target.value }))} /></Field>
                          <Field label="ساعت شروع ضبط"><Input type="time" value={selectedCandidate.inspection.recordingStartTime.slice(0, 5)} onChange={(event) => updateInspection(selectedCandidate.candidateId || '', (inspection) => ({ ...inspection, recordingStartTime: event.target.value ? `${event.target.value}:00` : '' }))} /></Field>
                          <Field label="تاریخ پایان ضبط"><Input type="date" value={selectedCandidate.inspection.recordingEnd} onChange={(event) => updateInspection(selectedCandidate.candidateId || '', (inspection) => ({ ...inspection, recordingEnd: event.target.value }))} /></Field>
                          <Field label="ساعت پایان ضبط"><Input type="time" value={selectedCandidate.inspection.recordingEndTime.slice(0, 5)} onChange={(event) => updateInspection(selectedCandidate.candidateId || '', (inspection) => ({ ...inspection, recordingEndTime: event.target.value ? `${event.target.value}:00` : '' }))} /></Field>
                          <Field label="دوربین"><Select value={selectedCandidate.inspection.camera} onChange={(event) => updateInspection(selectedCandidate.candidateId || '', (inspection) => ({ ...inspection, camera: event.target.value as NonNullable<VehicleImportCandidate['inspection']>['camera'] }))}>{EQUIPMENT_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</Select></Field>
                          <Field label="ردیاب"><Select value={selectedCandidate.inspection.gps} onChange={(event) => updateInspection(selectedCandidate.candidateId || '', (inspection) => ({ ...inspection, gps: event.target.value as NonNullable<VehicleImportCandidate['inspection']>['gps'] }))}>{EQUIPMENT_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</Select></Field>
                          <Field label="کپسول آتش‌نشانی"><Select value={selectedCandidate.inspection.fireExtinguisher} onChange={(event) => updateInspection(selectedCandidate.candidateId || '', (inspection) => ({ ...inspection, fireExtinguisher: event.target.value as NonNullable<VehicleImportCandidate['inspection']>['fireExtinguisher'] }))}>{EQUIPMENT_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</Select></Field>
                          <Field label="چراغ‌ها"><Select value={selectedCandidate.inspection.lights} onChange={(event) => updateInspection(selectedCandidate.candidateId || '', (inspection) => ({ ...inspection, lights: event.target.value as NonNullable<VehicleImportCandidate['inspection']>['lights'] }))}>{EQUIPMENT_OPTIONS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</Select></Field>
                          <Field label="نام بازرس"><Input value={selectedCandidate.inspection.inspectorName} onChange={(event) => updateInspection(selectedCandidate.candidateId || '', (inspection) => ({ ...inspection, inspectorName: event.target.value }))} /></Field>
                          <Field label="نوع بازرسی"><Select value={selectedCandidate.inspection.type} onChange={(event) => updateInspection(selectedCandidate.candidateId || '', (inspection) => ({ ...inspection, type: event.target.value as 'regular' | 'early' }))}><option value="regular">دوره‌ای</option><option value="early">فوق‌العاده</option></Select></Field>
                          <Field label="دلیل بازرسی"><Textarea value={selectedCandidate.inspection.reason} onChange={(event) => updateInspection(selectedCandidate.candidateId || '', (inspection) => ({ ...inspection, reason: event.target.value }))} /></Field>
                          <Field label="توضیحات بازرسی"><Textarea value={selectedCandidate.inspection.notes} onChange={(event) => updateInspection(selectedCandidate.candidateId || '', (inspection) => ({ ...inspection, notes: event.target.value }))} /></Field>
                        </>
                      ) : (
                        <div className="span-2"><Button variant="outline" onClick={() => addInspection(selectedCandidate.candidateId || '')}>افزودن اطلاعات بازرسی به این ردیف</Button></div>
                      )}
                    </div>
                    <div className="table__actions" style={{ marginTop: 12 }}>
                      <Button variant="ghost" onClick={() => setState((previous) => ({ ...previous, editingCandidateId: '' }))}>بستن اصلاح</Button>
                      <Button variant="primary" icon="refresh" onClick={makePreview} disabled={busy || state.analysis?.ambiguities.length !== 0}>
                        {busy ? 'در حال بازسازی…' : 'اعمال اصلاح و بازسازی پیش‌نمایش'}
                      </Button>
                    </div>
                  </>
                ) : <div className="notice notice--warn">ردیف برای اصلاح پیدا نشد؛ فایل را دوباره تحلیل کنید.</div>}
              </section>
            ) : null}

            {state.hasUnsavedChanges ? <div className="notice notice--warn">پیش‌نمایش با اصلاحات اخیر همگام نیست؛ برای ثبت باید «اعمال اصلاح و بازسازی پیش‌نمایش» را بزنید.</div> : null}

            <div className="table-wrap scroll-y vehicle-import__table-wrap">
              <table className="table table--compact">
                <thead>
                  <tr><th>ردیف / برگه</th><th>پلاک / خودرو از دیتابیس</th><th>نتیجه تطبیق</th><th>جزئیات کامل بازرسی</th><th>مغایرت‌ها و خطاها</th><th>اصلاح</th></tr>
                </thead>
                <tbody>
                  {state.preview.rows.map((row) => (
                    <tr key={row.candidateId}>
                      <td className="num">
                        {toFaDigits(row.rowNumber)}
                        {row.source ? <div className="tiny muted">{row.source}</div> : null}
                      </td>
                      <td>
                        <div className="table__cell-strong">{row.plate}</div>
                        <div className="tiny muted">{row.driverName || 'راننده ثبت نشده'} · {row.ownerName || 'مالک نامشخص'}</div>
                        <div className="tiny muted">دوربین: {row.cameraAsset || '—'} · ردیاب: {row.gpsAsset || '—'}</div>
                        <div className="tiny muted">وضعیت خودرو: {row.vehicleActive === null ? 'نامشخص' : row.vehicleActive ? 'فعال' : 'غیرفعال'}</div>
                        {row.vehicleNotes ? <div className="tiny muted">یادداشت خودرو: {row.vehicleNotes}</div> : null}
                      </td>
                      <td>
                        <div><span className={`badge ${ACTION_TONES[row.vehicleAction] || 'badge--neutral'}`}>{ACTION_LABELS[row.vehicleAction] || row.vehicleAction}</span></div>
                        <div style={{ marginTop: 4 }}><span className={`badge ${ACTION_TONES[row.inspectionAction] || 'badge--neutral'}`}>{ACTION_LABELS[row.inspectionAction] || row.inspectionAction}</span></div>
                        {row.inspectionAt ? <div className="tiny muted" style={{ marginTop: 4 }}>{toFaDigits(new Date(row.inspectionAt).toLocaleString('fa-IR'))}</div> : null}
                        {row.inspectionSummary ? <div className="tiny muted" style={{ marginTop: 4 }}>{row.inspectionSummary}</div> : null}
                      </td>
                      <td className="small">
                        {row.inspection ? <>
                          <div>شیفت {row.inspection.shift || 'نامشخص'} · دوربین {statusLabel(row.inspection.camera)} · ردیاب {statusLabel(row.inspection.gps)}</div>
                          <div>کپسول {statusLabel(row.inspection.fireExtinguisher)} · چراغ {statusLabel(row.inspection.lights)} · نتیجه فایل {row.inspection.result === 'failed' ? 'دارای نقص' : row.inspection.result === 'passed' ? 'سالم' : 'نامشخص'}</div>
                          <div className="tiny muted">ضبط: {toFaDigits(row.inspection.recordingStart || '—')} {toFaDigits(row.inspection.recordingStartTime || '')} تا {toFaDigits(row.inspection.recordingEnd || '—')} {toFaDigits(row.inspection.recordingEndTime || '')}</div>
                          <div className="tiny muted">بازرس: {row.inspection.inspectorName || 'نامشخص'} · نوع: {row.inspection.type === 'early' ? 'فوق‌العاده' : 'دوره‌ای'}</div>
                          {row.inspection.reason ? <div className="tiny muted">دلیل: {row.inspection.reason}</div> : null}
                          {row.inspection.notes ? <div className="tiny muted">توضیحات: {row.inspection.notes}</div> : null}
                        </> : <span className="muted">بدون سابقه بازرسی</span>}
                      </td>
                      <td className="vehicle-import__issues">
                        {row.errors.map((issue, index) => <div className="text-danger" key={`e-${index}`}>{issue}</div>)}
                        {row.warnings.map((issue, index) => <div className="text-warn" key={`w-${index}`}>{issue}</div>)}
                        {!row.errors.length && !row.warnings.length ? <span className="muted">—</span> : null}
                      </td>
                      <td><Button size="sm" variant="outline" icon="edit" onClick={() => setState((previous) => ({ ...previous, editingCandidateId: row.candidateId }))}>اصلاح</Button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="notice notice--info">خودروی جدید بدون شماره اموال دوربین ثبت نمی‌شود؛ مالک خالی از نام راننده پر می‌شود. ردیف‌های ناقص یا تکراری ثبت نمی‌شوند. ساعت‌های بازه ضبطِ فاقد ساعت به‌صورت کل روز در نظر گرفته می‌شود؛ پیش از تأیید، پیش‌نمایش را بررسی کنید.</div>
            <div className="form-grid">
              <Field label="دلیل تأیید درون‌ریزی" required hint="این دلیل در گزارش ممیزی ثبت می‌شود.">
                <Textarea value={state.auditReason} onChange={(event) => setState((previous) => ({ ...previous, auditReason: event.target.value }))} maxLength={2000} placeholder="منبع فایل، دوره سوابق یا مجوز انجام درون‌ریزی را بنویسید." disabled={busy} />
              </Field>
              <Field label="گذرواژه فعلی مدیر اصلی" required hint="برای تأیید هویت مجدداً بررسی می‌شود.">
                <Input type="password" autoComplete="current-password" value={state.currentPassword} onChange={(event) => setState((previous) => ({ ...previous, currentPassword: event.target.value }))} maxLength={128} disabled={busy} />
              </Field>
            </div>
            {!state.preview.summary.newInspections ? (
              <div className="notice notice--warn">هیچ سابقه بازرسی جدید و قابل ثبت وجود ندارد؛ تکراری‌ها و ردیف‌های مسدود تغییری نمی‌کنند.</div>
            ) : null}
          </>
        ) : null}
      </div>
    </Modal>
  );
}
