import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type { Column } from '../../components/ui/DataTable';
import { DataTable } from '../../components/ui/DataTable';
import { EmptyState } from '../../components/ui/EmptyState';
import { Pagination } from '../../components/ui/Pagination';
import { Badge, EquipmentStatusBadge, ResultBadge, TypeBadge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Field, Input, SearchField, Select, Textarea } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { PageHeader } from '../../components/ui/PageHeader';
import { Tabs } from '../../components/ui/Tabs';
import { api } from '../../lib/api';
import { formatDateTime, toDateTimeLocalValue } from '../../lib/dates';
import { toFaDigits } from '../../lib/digits';
import { EQUIPMENT_LABELS, shiftLabel } from '../../lib/schedule';
import { useApp } from '../../state/AppStore';
import type { EquipmentStatus, Inspection, InspectionAuditEntry, InspectionAuditOperation, InspectionPage } from '../../types';

const PAGE_SIZE = 25;
const OPERATION_LABELS: Record<InspectionAuditOperation, string> = {
  create: 'ثبت',
  edit: 'ویرایش',
  delete: 'حذف نرم',
  restore: 'بازیابی',
};
const EQUIPMENT_STATUSES: EquipmentStatus[] = ['ok', 'faulty', 'missing', 'na'];

interface EditForm {
  plateSnapshot: string;
  driverSnapshot: string;
  camera: EquipmentStatus;
  gps: EquipmentStatus;
  fireExtinguisher: EquipmentStatus;
  lights: EquipmentStatus;
  shift: 'A' | 'B' | 'C';
  recordingStart: string;
  recordingStartTime: string;
  recordingEnd: string;
  recordingEndTime: string;
  inspectedAt: string;
  type: 'regular' | 'early';
  reason: string;
  notes: string;
}

function editFormFrom(item: Inspection): EditForm {
  const date = new Date(item.inspectedAt);
  return {
    plateSnapshot: item.plateSnapshot,
    driverSnapshot: item.driverSnapshot,
    camera: item.camera,
    gps: item.gps || 'na',
    fireExtinguisher: item.fireExtinguisher,
    lights: item.lights,
    shift: item.shift,
    recordingStart: String(item.recordingStart).slice(0, 10),
    recordingStartTime: String(item.recordingStartTime || '').slice(0, 5),
    recordingEnd: String(item.recordingEnd).slice(0, 10),
    recordingEndTime: String(item.recordingEndTime || '').slice(0, 5),
    inspectedAt: Number.isNaN(date.getTime()) ? '' : toDateTimeLocalValue(date),
    type: item.type,
    reason: item.reason || '',
    notes: item.notes || '',
  };
}

function dateTimeValue(value: unknown): string {
  const text = String(value ?? '');
  if (!text) return '—';
  return formatDateTime(text);
}

function Snapshot({ value }: { value: Record<string, unknown> | null }) {
  if (!value) return <div className="empty__text">برای این عملیات تصویر قبلی وجود ندارد.</div>;
  const fields: Array<[string, string]> = [
    ['id', 'شناسه گزارش'],
    ['plateSnapshot', 'پلاک ثبت‌شده'],
    ['driverSnapshot', 'راننده'],
    ['vehicleId', 'شناسه خودرو'],
    ['inspectorName', 'بازرس'],
    ['inspectedAt', 'زمان بازرسی'],
    ['shift', 'شیفت'],
    ['camera', 'دوربین'],
    ['gps', 'ردیاب'],
    ['fireExtinguisher', 'کپسول آتش‌نشانی'],
    ['lights', 'چراغ‌ها'],
    ['recordingStart', 'شروع ضبط'],
    ['recordingEnd', 'پایان ضبط'],
    ['type', 'نوع بازرسی'],
    ['reason', 'دلیل بازرسی'],
    ['notes', 'توضیحات'],
    ['result', 'نتیجه'],
    ['deletedAt', 'زمان حذف نرم'],
    ['deletedByName', 'حذف‌کننده'],
  ];
  return (
    <div className="kv">
      {fields.map(([key, label]) => {
        const raw = value[key];
        if (raw === undefined || raw === null || raw === '') return null;
        const shown = key === 'inspectedAt' || key === 'createdAt' || key === 'deletedAt'
          ? dateTimeValue(raw)
          : String(raw);
        return (
          <div className="kv__item" key={key}>
            <span className="kv__label">{label}</span>
            <span className="kv__value">{shown}</span>
          </div>
        );
      })}
    </div>
  );
}

export function ConfidentialInspectionsPage() {
  const { notify, refreshData, serverMode } = useApp();
  const [tab, setTab] = useState('reports');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [inspectionPage, setInspectionPage] = useState<InspectionPage>({ inspections: [], total: 0, page: 1, pageSize: PAGE_SIZE });
  const [loading, setLoading] = useState(true);
  const [auditSearch, setAuditSearch] = useState('');
  const [auditFrom, setAuditFrom] = useState('');
  const [auditTo, setAuditTo] = useState('');
  const [operation, setOperation] = useState('all');
  const [actorId, setActorId] = useState('all');
  const [auditPageNumber, setAuditPageNumber] = useState(1);
  const [auditPage, setAuditPage] = useState<Awaited<ReturnType<typeof api.inspectionAudit>> | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [editing, setEditing] = useState<Inspection | null>(null);
  const [editForm, setEditForm] = useState<EditForm | null>(null);
  const [auditReason, setAuditReason] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [pendingAction, setPendingAction] = useState<{ kind: 'delete' | 'restore'; inspection: Inspection } | null>(null);
  const [selectedAudit, setSelectedAudit] = useState<InspectionAuditEntry | null>(null);
  const [saving, setSaving] = useState(false);

  const loadInspections = useCallback(async () => {
    setLoading(true);
    try {
      const response = await api.managedInspections({ search, from, to, status, page });
      setInspectionPage(response);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'دریافت گزارش‌های محرمانه انجام نشد.', 'danger');
    } finally {
      setLoading(false);
    }
  }, [search, from, to, status, page, refreshKey, notify]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadInspections(), 250);
    return () => window.clearTimeout(timer);
  }, [loadInspections]);

  const loadAudit = useCallback(async () => {
    setAuditLoading(true);
    try {
      setAuditPage(await api.inspectionAudit({
        search: auditSearch,
        from: auditFrom,
        to: auditTo,
        operation,
        actorId: actorId === 'all' ? '' : actorId,
        page: auditPageNumber,
      }));
    } catch (error) {
      notify(error instanceof Error ? error.message : 'دریافت تاریخچه محرمانه انجام نشد.', 'danger');
    } finally {
      setAuditLoading(false);
    }
  }, [auditSearch, auditFrom, auditTo, operation, actorId, auditPageNumber, refreshKey, notify]);

  useEffect(() => {
    if (tab !== 'audit') return undefined;
    const timer = window.setTimeout(() => void loadAudit(), 250);
    return () => window.clearTimeout(timer);
  }, [tab, loadAudit]);

  const inspectionColumns: Column<Inspection>[] = useMemo(() => [
    {
      key: 'date',
      header: 'زمان بازرسی',
      render: (item) => <span className="small nowrap">{formatDateTime(item.inspectedAt)}</span>,
    },
    {
      key: 'plate',
      header: 'پلاک و راننده',
      render: (item) => <div><div className="table__cell-strong">{item.plateSnapshot}</div><div className="tiny muted">{item.driverSnapshot}</div></div>,
    },
    { key: 'inspector', header: 'بازرس', render: (item) => <span className="small">{item.inspectorName}</span> },
    { key: 'result', header: 'نتیجه', render: (item) => <ResultBadge result={item.result} /> },
    {
      key: 'deleted',
      header: 'وضعیت',
      render: (item) => item.deletedAt ? <Badge tone="warn">حذف نرم‌شده</Badge> : <Badge tone="ok">فعال</Badge>,
    },
    {
      key: 'actions',
      header: '',
      align: 'end',
      render: (item) => (
        <div className="table__actions">
          {!item.deletedAt ? <Button size="sm" variant="outline" icon="edit" onClick={() => {
            setEditing(item);
            setEditForm(editFormFrom(item));
            setAuditReason('');
            setCurrentPassword('');
          }}>ویرایش</Button> : null}
          {item.deletedAt ? (
            <Button size="sm" variant="outline" icon="history" onClick={() => openAction('restore', item)}>بازیابی</Button>
          ) : (
            <Button size="sm" variant="danger" icon="close" onClick={() => openAction('delete', item)}>حذف نرم</Button>
          )}
        </div>
      ),
    },
  ], []);

  const auditColumns: Column<InspectionAuditEntry>[] = useMemo(() => [
    { key: 'date', header: 'زمان', render: (entry) => <span className="small nowrap">{formatDateTime(entry.at)}</span> },
    { key: 'actor', header: 'مدیر', render: (entry) => <span className="small">{entry.actorName}</span> },
    { key: 'operation', header: 'عملیات', render: (entry) => <Badge tone={entry.operation === 'delete' ? 'warn' : 'info'}>{OPERATION_LABELS[entry.operation]}</Badge> },
    { key: 'entity', header: 'شناسه گزارش', render: (entry) => <span className="tiny num">{entry.entityId}</span> },
    { key: 'reason', header: 'دلیل', render: (entry) => <span className="small">{entry.reason}</span> },
    { key: 'details', header: '', align: 'end', render: (entry) => <Button size="sm" variant="outline" icon="eye" onClick={() => setSelectedAudit(entry)}>تصاویر قبل/بعد</Button> },
  ], []);

  function openAction(kind: 'delete' | 'restore', inspection: Inspection) {
    setPendingAction({ kind, inspection });
    setAuditReason('');
    setCurrentPassword('');
  }

  const clearSensitiveState = () => {
    setEditing(null);
    setEditForm(null);
    setPendingAction(null);
    setAuditReason('');
    setCurrentPassword('');
  };

  const submitEdit = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing || !editForm) return;
    if (!auditReason.trim() || !currentPassword) {
      notify('برای ویرایش، دلیل و گذرواژه فعلی الزامی است.', 'danger');
      return;
    }
    const inspectedAt = new Date(editForm.inspectedAt);
    if (Number.isNaN(inspectedAt.getTime())) {
      notify('تاریخ و ساعت بازرسی معتبر نیست.', 'danger');
      return;
    }
    setSaving(true);
    try {
      const updated: Inspection = {
        ...editing,
        ...editForm,
        inspectedAt: inspectedAt.toISOString(),
      };
      await api.updateManagedInspection(editing.id, updated, auditReason, currentPassword);
      await refreshData();
      notify('گزارش بازرسی ویرایش شد و تغییرات در تاریخچه محرمانه ثبت شد.', 'ok');
      clearSensitiveState();
      setRefreshKey((value) => value + 1);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'ویرایش گزارش انجام نشد.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const submitAction = async () => {
    if (!pendingAction) return;
    if (!auditReason.trim() || !currentPassword) {
      notify('برای این عملیات دلیل و گذرواژه فعلی الزامی است.', 'danger');
      return;
    }
    setSaving(true);
    try {
      const { kind, inspection } = pendingAction;
      if (kind === 'delete') await api.deleteManagedInspection(inspection.id, auditReason, currentPassword);
      else await api.restoreManagedInspection(inspection.id, auditReason, currentPassword);
      await refreshData();
      notify(kind === 'delete' ? 'گزارش حذف نرم شد؛ اطلاعات و سوابق آن حفظ شده‌اند.' : 'گزارش بازیابی شد.', 'ok');
      clearSensitiveState();
      setRefreshKey((value) => value + 1);
    } catch (error) {
      notify(error instanceof Error ? error.message : 'عملیات انجام نشد.', 'danger');
    } finally {
      setSaving(false);
    }
  };

  const reportPageCount = Math.max(1, Math.ceil(inspectionPage.total / (inspectionPage.pageSize || PAGE_SIZE)));
  const auditPageCount = Math.max(1, Math.ceil((auditPage?.total || 0) / (auditPage?.pageSize || PAGE_SIZE)));

  return (
    <>
      <PageHeader
        title="سوابق مدیریتی محرمانه"
        subtitle="مدیریت گزارش‌های بازرسی و تاریخچه غیرقابل‌ویرایش عملیات حساس"
      />
      {!serverMode ? <div className="notice notice--warn mb-14">برای مشاهده این بخش باید سرور و دیتابیس فعال باشند.</div> : null}
      <section className="card">
        <div className="card__body" style={{ paddingBottom: 0 }}>
          <Tabs
            value={tab}
            onChange={(value) => setTab(value)}
            tabs={[
              { id: 'reports', label: 'مدیریت گزارش‌ها', count: inspectionPage.total },
              { id: 'audit', label: 'تاریخچه محرمانه', count: auditPage?.total },
            ]}
          />
          <div className="notice notice--info mt-14">
            این اطلاعات فقط از API محرمانه و برای مدیر اصلی قابل دریافت است. حذف گزارش‌ها نرم است و هیچ‌گاه داده یا سابقه بازرسی و حراست پاک نمی‌شود.
          </div>
        </div>

        {tab === 'reports' ? (
          <>
            <div className="card__body" style={{ paddingBottom: 0 }}>
              <div className="report-filters">
                <Field label="جستجو">
                  <SearchField value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="پلاک، راننده، بازرس یا شناسه" aria-label="جستجوی گزارش" />
                </Field>
                <Field label="از تاریخ"><Input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} /></Field>
                <Field label="تا تاریخ"><Input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} /></Field>
                <Field label="وضعیت">
                  <Select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
                    <option value="all">همه گزارش‌ها</option><option value="active">فعال</option><option value="deleted">حذف نرم‌شده</option>
                  </Select>
                </Field>
              </div>
              <div className="small muted mt-14">{loading ? 'در حال دریافت گزارش‌ها…' : `${toFaDigits(inspectionPage.total)} گزارش یافت شد`}</div>
            </div>
            <DataTable
              columns={inspectionColumns}
              rows={inspectionPage.inspections}
              keyOf={(item) => item.id}
              compact
              empty={<EmptyState icon="history" title={loading ? 'در حال دریافت…' : 'گزارشی یافت نشد'} text="فیلترهای جستجو یا وضعیت را تغییر دهید." />}
            />
            <Pagination page={page} pageCount={reportPageCount} total={inspectionPage.total} pageSize={inspectionPage.pageSize || PAGE_SIZE} onPageChange={setPage} unit="گزارش" />
          </>
        ) : (
          <>
            <div className="card__body" style={{ paddingBottom: 0 }}>
              <div className="report-filters">
                <Field label="جستجو"><SearchField value={auditSearch} onChange={(event) => { setAuditSearch(event.target.value); setAuditPageNumber(1); }} placeholder="شناسه گزارش، مدیر یا دلیل" aria-label="جستجو در تاریخچه محرمانه" /></Field>
                <Field label="از تاریخ"><Input type="date" value={auditFrom} onChange={(event) => { setAuditFrom(event.target.value); setAuditPageNumber(1); }} /></Field>
                <Field label="تا تاریخ"><Input type="date" value={auditTo} onChange={(event) => { setAuditTo(event.target.value); setAuditPageNumber(1); }} /></Field>
                <Field label="نوع عملیات"><Select value={operation} onChange={(event) => { setOperation(event.target.value); setAuditPageNumber(1); }}><option value="all">همه عملیات</option><option value="create">ثبت</option><option value="edit">ویرایش</option><option value="delete">حذف نرم</option><option value="restore">بازیابی</option></Select></Field>
                <Field label="مدیر"><Select value={actorId} onChange={(event) => { setActorId(event.target.value); setAuditPageNumber(1); }}><option value="all">همه مدیران</option>{(auditPage?.users || []).map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}</Select></Field>
              </div>
              <div className="small muted mt-14">{auditLoading ? 'در حال دریافت تاریخچه…' : `${toFaDigits(auditPage?.total || 0)} عملیات ثبت شده`}</div>
            </div>
            <DataTable
              columns={auditColumns}
              rows={auditPage?.entries || []}
              keyOf={(entry) => entry.id}
              compact
              empty={<EmptyState icon="shield" title={auditLoading ? 'در حال دریافت…' : 'رخدادی یافت نشد'} text="فیلترها را تغییر دهید یا گزارش‌های مدیریتی را بررسی کنید." />}
            />
            <Pagination page={auditPageNumber} pageCount={auditPageCount} total={auditPage?.total || 0} pageSize={auditPage?.pageSize || PAGE_SIZE} onPageChange={setAuditPageNumber} unit="رخداد" />
          </>
        )}
      </section>

      <Modal
        open={Boolean(editing && editForm)}
        title="ویرایش گزارش بازرسی"
        subtitle="تصویر قبل و بعد و دلیل ویرایش به‌صورت محرمانه ذخیره می‌شوند."
        onClose={clearSensitiveState}
        size="lg"
        footer={<><Button variant="ghost" onClick={clearSensitiveState}>انصراف</Button><Button variant="primary" icon="check" onClick={() => document.querySelector<HTMLFormElement>('#confidential-edit-form')?.requestSubmit()} disabled={saving}>{saving ? 'در حال ذخیره…' : 'ثبت ویرایش'}</Button></>}
      >
        {editing && editForm ? (
          <form id="confidential-edit-form" onSubmit={submitEdit} className="stack-16">
            <div className="form-grid">
              <Field label="پلاک ثبت‌شده"><Input value={editForm.plateSnapshot} onChange={(event) => setEditForm({ ...editForm, plateSnapshot: event.target.value })} /></Field>
              <Field label="نام راننده"><Input value={editForm.driverSnapshot} onChange={(event) => setEditForm({ ...editForm, driverSnapshot: event.target.value })} /></Field>
              <Field label="تاریخ و ساعت"><Input type="datetime-local" value={editForm.inspectedAt} onChange={(event) => setEditForm({ ...editForm, inspectedAt: event.target.value })} /></Field>
              <Field label="شیفت"><Select value={editForm.shift} onChange={(event) => setEditForm({ ...editForm, shift: event.target.value as EditForm['shift'] })}><option value="A">شیفت A</option><option value="B">شیفت B</option><option value="C">شیفت C</option></Select></Field>
              <Field label="دوربین"><Select value={editForm.camera} onChange={(event) => setEditForm({ ...editForm, camera: event.target.value as EquipmentStatus })}>{EQUIPMENT_STATUSES.map((item) => <option key={item} value={item}>{statusLabel(item)}</option>)}</Select></Field>
              <Field label="ردیاب"><Select value={editForm.gps} onChange={(event) => setEditForm({ ...editForm, gps: event.target.value as EquipmentStatus })}>{EQUIPMENT_STATUSES.map((item) => <option key={item} value={item}>{statusLabel(item)}</option>)}</Select></Field>
              <Field label="کپسول آتش‌نشانی"><Select value={editForm.fireExtinguisher} onChange={(event) => setEditForm({ ...editForm, fireExtinguisher: event.target.value as EquipmentStatus })}>{EQUIPMENT_STATUSES.map((item) => <option key={item} value={item}>{statusLabel(item)}</option>)}</Select></Field>
              <Field label="چراغ‌ها"><Select value={editForm.lights} onChange={(event) => setEditForm({ ...editForm, lights: event.target.value as EquipmentStatus })}>{EQUIPMENT_STATUSES.map((item) => <option key={item} value={item}>{statusLabel(item)}</option>)}</Select></Field>
              <Field label="تاریخ شروع ضبط"><Input type="date" value={editForm.recordingStart} onChange={(event) => setEditForm({ ...editForm, recordingStart: event.target.value })} /></Field>
              <Field label="ساعت شروع ضبط"><Input type="time" value={editForm.recordingStartTime} onChange={(event) => setEditForm({ ...editForm, recordingStartTime: event.target.value })} /></Field>
              <Field label="تاریخ پایان ضبط"><Input type="date" value={editForm.recordingEnd} onChange={(event) => setEditForm({ ...editForm, recordingEnd: event.target.value })} /></Field>
              <Field label="ساعت پایان ضبط"><Input type="time" value={editForm.recordingEndTime} onChange={(event) => setEditForm({ ...editForm, recordingEndTime: event.target.value })} /></Field>
              <Field label="نوع بازرسی"><Select value={editForm.type} onChange={(event) => setEditForm({ ...editForm, type: event.target.value as EditForm['type'] })}><option value="regular">دوره‌ای</option><option value="early">فوق‌العاده</option></Select></Field>
              <Field label="دلیل بازرسی"><Textarea value={editForm.reason} onChange={(event) => setEditForm({ ...editForm, reason: event.target.value })} /></Field>
              <Field label="توضیحات"><Textarea value={editForm.notes} onChange={(event) => setEditForm({ ...editForm, notes: event.target.value })} /></Field>
            </div>
            <hr className="divider" />
            <div className="form-grid">
              <Field label="دلیل مدیریتی ویرایش" required className="span-2"><Textarea value={auditReason} onChange={(event) => setAuditReason(event.target.value)} placeholder="علت دقیق ویرایش گزارش" /></Field>
              <Field label="گذرواژه فعلی مدیر اصلی" required><Input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></Field>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(pendingAction)}
        title={pendingAction?.kind === 'delete' ? 'حذف نرم گزارش' : 'بازیابی گزارش'}
        subtitle="عملیات فقط با دلیل و تأیید دوباره گذرواژه انجام می‌شود و در تاریخچه محرمانه ثبت خواهد شد."
        onClose={clearSensitiveState}
        footer={<><Button variant="ghost" onClick={clearSensitiveState}>انصراف</Button><Button variant={pendingAction?.kind === 'delete' ? 'danger' : 'primary'} icon={pendingAction?.kind === 'delete' ? 'close' : 'history'} onClick={() => void submitAction()} disabled={saving}>{saving ? 'در حال انجام…' : pendingAction?.kind === 'delete' ? 'حذف نرم' : 'بازیابی گزارش'}</Button></>}
      >
        {pendingAction ? <div className="stack-16"><div><strong>{pendingAction.inspection.plateSnapshot}</strong><div className="tiny muted">{pendingAction.inspection.driverSnapshot} · {formatDateTime(pendingAction.inspection.inspectedAt)}</div></div><div className="notice notice--warn">گزارش حذف‌شده از فهرست‌های عادی کنار گذاشته می‌شود؛ رکورد و سوابق مرتبط در دیتابیس و نسخه پشتیبان باقی می‌مانند.</div><Field label="دلیل عملیات" required><Textarea value={auditReason} onChange={(event) => setAuditReason(event.target.value)} placeholder="علت حذف یا بازیابی" /></Field><Field label="گذرواژه فعلی مدیر اصلی" required><Input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></Field></div> : null}
      </Modal>

      <Modal open={Boolean(selectedAudit)} title="جزئیات تاریخچه مدیریتی" subtitle={selectedAudit ? `${OPERATION_LABELS[selectedAudit.operation]} گزارش ${selectedAudit.entityId} · ${formatDateTime(selectedAudit.at)}` : undefined} onClose={() => setSelectedAudit(null)} size="lg" footer={<Button variant="outline" onClick={() => setSelectedAudit(null)}>بستن</Button>}>
        {selectedAudit ? <div className="stack-16"><div className="notice notice--info"><div><strong>دلیل ثبت‌شده:</strong> {selectedAudit.reason}<div className="tiny mt-8">اقدام‌کننده: {selectedAudit.actorName}</div></div></div><div className="grid-2"><section className="card"><div className="card__head"><div className="card__title">پیش از عملیات</div></div><div className="card__body"><Snapshot value={selectedAudit.before} /></div></section><section className="card"><div className="card__head"><div className="card__title">پس از عملیات</div></div><div className="card__body"><Snapshot value={selectedAudit.after} /></div></section></div></div> : null}
      </Modal>
    </>
  );
}

function statusLabel(status: EquipmentStatus): string {
  if (status === 'ok') return 'سالم';
  if (status === 'faulty') return 'معیوب';
  if (status === 'missing') return 'مفقود';
  return 'ثبت نشده';
}
