import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  ActivityAction,
  ActivityLog,
  AppSettings,
  Database,
  EquipmentStatus,
  Inspection,
  MailStatus,
  Permission,
  Plate,
  RoleId,
  RolePermissions,
  Session,
  Shift,
  User,
  Vehicle,
} from '../types';
import { createSeedDatabase } from '../data/seed';
import { clearSession, loadDatabase, loadSession, saveDatabase, saveSession } from '../lib/storage';
import { applySeo, applyTheme, brandTitle, resolveSettings, watchSystemTheme } from '../lib/settings';
import { SESSION_IDLE_MS, checkPasswordStrength } from '../lib/security';
import { setReportBrand } from '../lib/export';
import * as apiClient from '../lib/api';
import { createId } from '../lib/ids';
import { effectivePermissions, roleLabel } from '../lib/permissions';
import { dateKeyOfIso, todayKey } from '../lib/dates';
import { formatPlate, plateSearchKey } from '../lib/plates';
import {
  equipmentDefects,
  inspectionEligibility,
  vehicleSummary,
  type InspectionEligibility,
  type VehicleSummary,
} from '../lib/schedule';

/* ─────────────────────────────────────────────────────────────
   Input shapes
   ───────────────────────────────────────────────────────────── */

export interface NewVehicleInput {
  plate: Plate;
  driverName: string;
  ownerName: string;
  cameraAsset: string;
  gpsAsset: string;
  active: boolean;
  notes: string;
}

export interface NewInspectionInput {
  vehicleId: string;
  camera: EquipmentStatus;
  fireExtinguisher: EquipmentStatus;
  lights: EquipmentStatus;
  shift: Shift;
  recordingStart: string;
  recordingStartTime?: string;
  recordingEnd: string;
  recordingEndTime?: string;
  inspectedAt: string;
  reason: string;
  notes: string;
}

export interface PrimaryInspectionAuditInput {
  currentPassword: string;
  auditReason: string;
}

export interface NewUserInput {
  fullName: string;
  username: string;
  email: string;
  password: string;
  roleId: RoleId;
  phone: string;
  active: boolean;
}

export interface MutationResult {
  ok: boolean;
  message?: string;
}

export interface InspectionResult extends MutationResult {
  inspection?: Inspection;
}

export interface VehicleResult extends MutationResult {
  vehicle?: Vehicle;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'ok' | 'danger' | 'warn' | 'info';
}

/* ─────────────────────────────────────────────────────────────
   Context
   ───────────────────────────────────────────────────────────── */

interface AppContextValue {
  vehicles: Vehicle[];
  inspections: Inspection[];
  users: User[];
  logs: ActivityLog[];
  rolePermissions: RolePermissions;
  currentUser: User | null;
  permissions: Permission[];
  can: (permission: Permission) => boolean;
  today: string;
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => MutationResult;
  serverMode: boolean;
  isPrimaryAdmin: boolean;
  refreshData: () => Promise<void>;
  /** وضعیت صندوق ایمیل سازمانی (اوت‌لوک) و شمار پیام‌های خوانده‌نشده */
  mail: MailStatus;
  refreshMail: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<MutationResult>;
  logout: () => void;
  addVehicle: (input: NewVehicleInput) => VehicleResult;
  updateVehicle: (id: string, input: NewVehicleInput) => MutationResult;
  archiveVehicle: (id: string) => MutationResult;
  restoreVehicle: (id: string) => MutationResult;
  addInspection: (input: NewInspectionInput, audit?: PrimaryInspectionAuditInput) => Promise<InspectionResult>;
  addUser: (input: NewUserInput) => MutationResult;
  updateUser: (id: string, input: NewUserInput) => MutationResult;
  toggleUserActive: (id: string) => MutationResult;
  setRolePermission: (roleId: RoleId, permission: Permission, enabled: boolean) => void;
  logExport: (description: string) => void;
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  toast: ToastMessage | null;
  summaryFor: (vehicleId: string) => VehicleSummary;
  eligibilityFor: (vehicleId: string, inspectedAt?: string) => InspectionEligibility;
}

const AppContext = createContext<AppContextValue | null>(null);

function makeLog(
  user: { id: string; fullName: string },
  action: ActivityAction,
  description: string,
  entityType: ActivityLog['entityType'],
  entityId: string,
  at = new Date().toISOString(),
): ActivityLog {
  return {
    id: createId('log'),
    at,
    userId: user.id,
    userName: user.fullName,
    action,
    description,
    entityType,
    entityId,
  };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<Database>(() => loadDatabase(createSeedDatabase));
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [today] = useState<string>(() => todayKey());
  const [dataSource, setDataSource] = useState<'local' | 'server'>(
    apiClient.getToken() ? 'server' : 'local',
  );
  const [bootState, setBootState] = useState<'checking' | 'ready' | 'error'>('checking');
  const [bootMessage, setBootMessage] = useState('');
  const [bootAttempt, setBootAttempt] = useState(0);
  const [isPrimaryAdmin, setIsPrimaryAdmin] = useState(false);
  const [mail, setMail] = useState<MailStatus>({
    configured: false,
    connected: false,
    accountEmail: '',
    unreadCount: 0,
  });

  useEffect(() => {
    if (dataSource === 'local') saveDatabase(db);
  }, [db, dataSource]);

  useEffect(() => {
    if (dataSource === 'server') return;
    if (session) saveSession(session);
    else clearSession();
  }, [session, dataSource]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const settings = useMemo(() => resolveSettings(db.settings), [db.settings]);

  useEffect(() => {
    applyTheme(settings);
    applySeo(settings);
    setReportBrand({
      name: brandTitle(settings),
      logo: settings.logoDataUrl || settings.logoLetter || 'چ',
    });

    /* در حالت «هماهنگ با سیستم»، تغییر تم سیستم‌عامل فوراً اعمال می‌شود. */
    if (settings.themeMode !== 'auto') return undefined;
    return watchSystemTheme(() => applyTheme(settings));
  }, [settings]);

  /* ── تشخیص حالت سرور / محلی ─────────────────────────────── */

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setBootState('checking');
      const probe = await apiClient.probeServer();
      if (cancelled) return;

      /* سرور در دسترس نیست → حالت محلی (بدون دیتابیس) */
      if (!probe.reachable) {
        setDataSource('local');
        setBootState('ready');
        return;
      }

      /* سرور بالاست ولی دیتابیس/ساختار آماده نیست.
         اگر سرور اصلاً دیتابیس تنظیم‌شده ندارد (مثل پیش‌نمایش)، حالت محلی ادامه می‌یابد. */
      if (!probe.ok) {
        if (!probe.configured) {
          setDataSource('local');
          setBootState('ready');
          return;
        }
        setDataSource('server');
        setBootMessage(probe.message || 'سرور پاسخ داد، ولی دیتابیس آماده نیست.');
        setBootState('error');
        return;
      }

      setDataSource('server');
      const storedToken = apiClient.getToken();
      const storedUserId = apiClient.getTokenUserId();

      if (storedToken && storedUserId) {
        try {
          const payload = await apiClient.api.data();
          if (cancelled) return;
          setDb(payload.data);
          setIsPrimaryAdmin(Boolean(payload.isPrimaryAdmin));
          setSession({ userId: storedUserId, at: new Date().toISOString() });
        } catch {
          apiClient.clearToken();
          setSession(null);
        }
      } else {
        setSession(null);
      }

      if (!cancelled) setBootState('ready');
    })();

    return () => {
      cancelled = true;
    };
  }, [bootAttempt]);

  const reloadFromServer = useCallback(async () => {
    if (!apiClient.getToken()) return;
    try {
      const payload = await apiClient.api.data();
      setDb(payload.data);
      setIsPrimaryAdmin(Boolean(payload.isPrimaryAdmin));
    } catch {
      /* اتصال موقتاً قطع است؛ داده‌های فعلی حفظ می‌شود */
    }
  }, []);

  const refreshData = useCallback(async () => {
    if (dataSource !== 'server' || !apiClient.getToken()) return;
    const payload = await apiClient.api.data();
    setDb(payload.data);
    setIsPrimaryAdmin(Boolean(payload.isPrimaryAdmin));
  }, [dataSource]);

  /** وضعیت صندوق ایمیل را از سرور می‌خواند (برای نشان کنار منو). */
  const refreshMail = useCallback(async () => {
    if (dataSource !== 'server' || !apiClient.getToken()) {
      setMail({ configured: false, connected: false, accountEmail: '', unreadCount: 0 });
      return;
    }
    try {
      setMail(await apiClient.api.mailStatus());
    } catch {
      setMail((prev) => ({ ...prev, unreadCount: 0 }));
    }
  }, [dataSource]);

  useEffect(() => {
    if (!session || dataSource !== 'server') {
      setMail({ configured: false, connected: false, accountEmail: '', unreadCount: 0 });
      return undefined;
    }
    void refreshMail();
    const timer = window.setInterval(() => void refreshMail(), 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, [session, dataSource, refreshMail]);

  const syncSave = useCallback(
    (operation: () => Promise<apiClient.DataResponse>) => {
      if (dataSource !== 'server') return;
      void operation()
        .then((payload) => setDb(payload.data))
        .catch((error: unknown) => {
          if (error instanceof apiClient.ApiError && error.status === 401) {
            apiClient.clearToken();
            setSession(null);
            setToast({
              id: Date.now(),
              text: 'نشست شما منقضی شده است؛ دوباره وارد شوید.',
              tone: 'warn',
            });
            return;
          }
          const message =
            error instanceof Error ? error.message : 'ذخیره‌سازی روی سرور انجام نشد.';
          setToast({ id: Date.now(), text: message, tone: 'danger' });
          void reloadFromServer();
        });
    },
    [dataSource, reloadFromServer],
  );

  const currentUser = useMemo(() => {
    if (!session) return null;
    const found = db.users.find((u) => u.id === session.userId);
    return found && found.active ? found : null;
  }, [session, db.users]);

  const permissions = useMemo<Permission[]>(
    () => (currentUser ? effectivePermissions(currentUser.roleId, db.permissions) : []),
    [currentUser, db.permissions],
  );

  const can = useCallback(
    (permission: Permission) => permissions.includes(permission),
    [permissions],
  );

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    setToast({ id: Date.now(), text, tone });
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>): MutationResult => {
      if (!currentUser) return { ok: false, message: 'ابتدا وارد سامانه شوید.' };
      if (!can('admin.settings')) {
        return { ok: false, message: 'شما مجوز تغییر تنظیمات سامانه را ندارید.' };
      }
      const nextSettings = resolveSettings({ ...(db.settings ?? {}), ...patch });
      syncSave(() => apiClient.api.patch('/settings', nextSettings));

      setDb((prev) => ({
        ...prev,
        settings: nextSettings,
        logs: [
          makeLog(
            currentUser,
            'settings.update',
            'به‌روزرسانی تنظیمات ظاهری و هویت سازمانی سامانه',
            'settings',
            'app-settings',
          ),
          ...prev.logs,
        ],
      }));
      return { ok: true };
    },
    [currentUser, can, db.settings, syncSave],
  );

  /**
   * حذف خودرو = بایگانی کردن.
   * سابقه خودرو و تمام بازرسی‌های آن برای همیشه حفظ می‌شود.
   */
  const archiveVehicle = useCallback(
    (id: string): MutationResult => {
      if (!currentUser) return { ok: false, message: 'ابتدا وارد سامانه شوید.' };
      if (!can('vehicles.manage')) return { ok: false, message: 'شما مجوز حذف خودرو را ندارید.' };
      const vehicle = db.vehicles.find((item) => item.id === id);
      if (!vehicle) return { ok: false, message: 'خودرو یافت نشد.' };

      const at = new Date().toISOString();
      syncSave(() => apiClient.api.del(`/vehicles/${id}`));

      setDb((prev) => ({
        ...prev,
        vehicles: prev.vehicles.map((item) =>
          item.id === id ? { ...item, active: false, archivedAt: at } : item,
        ),
        logs: [
          makeLog(
            currentUser,
            'vehicle.archive',
            `حذف خودرو ${vehicle.driverName} از فهرست ناوگان — سوابق بازرسی حفظ شد`,
            'vehicle',
            id,
          ),
          ...prev.logs,
        ],
      }));

      return { ok: true };
    },
    [currentUser, can, db.vehicles, syncSave],
  );

  const restoreVehicle = useCallback(
    (id: string): MutationResult => {
      if (!currentUser) return { ok: false, message: 'ابتدا وارد سامانه شوید.' };
      if (!can('vehicles.manage')) return { ok: false, message: 'شما مجوز بازگرداندن خودرو را ندارید.' };
      const vehicle = db.vehicles.find((item) => item.id === id);
      if (!vehicle) return { ok: false, message: 'خودرو یافت نشد.' };

      syncSave(() => apiClient.api.post(`/vehicles/${id}/restore`, {}));

      setDb((prev) => ({
        ...prev,
        vehicles: prev.vehicles.map((item) =>
          item.id === id ? { ...item, active: true, archivedAt: null } : item,
        ),
        logs: [
          makeLog(
            currentUser,
            'vehicle.update',
            `بازگرداندن خودرو ${vehicle.driverName} به فهرست ناوگان`,
            'vehicle',
            id,
          ),
          ...prev.logs,
        ],
      }));

      return { ok: true };
    },
    [currentUser, can, db.vehicles, syncSave],
  );

  const login = useCallback(
    async (identifier: string, password: string): Promise<MutationResult> => {
      const cleanIdentifier = identifier.trim().toLowerCase();

      if (dataSource === 'server') {
        try {
          const payload = await apiClient.api.login(cleanIdentifier, password);
          apiClient.setToken(payload.token, payload.user.id);
          setDb(payload.data);
          setIsPrimaryAdmin(Boolean(payload.isPrimaryAdmin));
          setSession({ userId: payload.user.id, at: new Date().toISOString() });
          return { ok: true };
        } catch (error) {
          return {
            ok: false,
            message: error instanceof Error ? error.message : 'ورود ناموفق بود.',
          };
        }
      }

      const user = db.users.find(
        (item) =>
          item.username.toLowerCase() === cleanIdentifier ||
          (item.email || '').toLowerCase() === cleanIdentifier,
      );
      if (!user || user.password !== password) {
        return { ok: false, message: 'ایمیل/نام کاربری یا گذرواژه نادرست است.' };
      }
      if (!user.active) {
        return { ok: false, message: 'حساب کاربری شما غیرفعال است؛ با مدیر سامانه تماس بگیرید.' };
      }
      const at = new Date().toISOString();
      setIsPrimaryAdmin(false);
      setSession({ userId: user.id, at });
      setDb((prev) => ({
        ...prev,
        users: prev.users.map((u) => (u.id === user.id ? { ...u, lastLoginAt: at } : u)),
        logs: [
          makeLog(user, 'auth.login', `ورود به سامانه با نقش ${roleLabel(user.roleId)}`, 'session', user.id, at),
          ...prev.logs,
        ],
      }));
      return { ok: true };
    },
    [dataSource, db.users],
  );

  const logout = useCallback(() => {
    if (currentUser && dataSource === 'local') {
      setDb((prev) => ({
        ...prev,
        logs: [
          makeLog(currentUser, 'auth.logout', 'خروج از سامانه', 'session', currentUser.id),
          ...prev.logs,
        ],
      }));
    }
    if (dataSource === 'server') apiClient.clearToken();
    setIsPrimaryAdmin(false);
    setSession(null);
  }, [currentUser, dataSource]);

  /* بستن خودکار نشست پس از ۳۰ دقیقه بی‌فعالیتی (امنیت حساب) */
  useEffect(() => {
    if (!session) return undefined;

    let timer = 0;
    const arm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        logout();
        notify('نشست شما به دلیل عدم فعالیت بسته شد؛ دوباره وارد شوید.', 'warn');
      }, SESSION_IDLE_MS);
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((name) => window.addEventListener(name, arm, { passive: true }));
    arm();

    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, arm));
    };
  }, [session, logout, notify]);

  const addVehicle = useCallback(
    (input: NewVehicleInput): VehicleResult => {
      if (!currentUser) return { ok: false, message: 'ابتدا وارد سامانه شوید.' };
      if (!can('vehicles.manage')) return { ok: false, message: 'شما مجوز ثبت خودرو را ندارید.' };
      if (!input.driverName.trim() || !input.ownerName.trim()) {
        return { ok: false, message: 'نام راننده و نام مالک خودرو الزامی است.' };
      }
      if (!input.cameraAsset.trim()) {
        return { ok: false, message: 'شماره اموال دوربین الزامی است.' };
      }
      const key = plateSearchKey(input.plate);
      if (db.vehicles.some((v) => plateSearchKey(v.plate) === key)) {
        return { ok: false, message: 'خودرویی با این پلاک در سامانه ثبت شده است.' };
      }

      const vehicle: Vehicle = {
        id: createId('veh'),
        plate: input.plate,
        driverName: input.driverName.trim(),
        ownerName: input.ownerName.trim(),
        cameraAsset: input.cameraAsset.trim(),
        gpsAsset: input.gpsAsset.trim(),
        active: input.active,
        notes: input.notes.trim(),
        createdAt: new Date().toISOString(),
        createdBy: currentUser.fullName,
      };

      syncSave(() =>
        apiClient.api.post('/vehicles', {
          id: vehicle.id,
          plate: vehicle.plate,
          driverName: vehicle.driverName,
          ownerName: vehicle.ownerName,
          cameraAsset: vehicle.cameraAsset,
          gpsAsset: vehicle.gpsAsset,
          active: vehicle.active,
          notes: vehicle.notes,
        }),
      );

      setDb((prev) => ({
        ...prev,
        vehicles: [vehicle, ...prev.vehicles],
        logs: [
          makeLog(
            currentUser,
            'vehicle.create',
            `ثبت خودرو جدید به نام راننده ${vehicle.driverName} (${vehicle.cameraAsset} / ${vehicle.gpsAsset})`,
            'vehicle',
            vehicle.id,
          ),
          ...prev.logs,
        ],
      }));

      return { ok: true, vehicle };
    },
    [currentUser, can, db.vehicles],
  );

  const updateVehicle = useCallback(
    (id: string, input: NewVehicleInput): MutationResult => {
      if (!currentUser) return { ok: false, message: 'ابتدا وارد سامانه شوید.' };
      if (!can('vehicles.manage')) return { ok: false, message: 'شما مجوز ویرایش خودرو را ندارید.' };
      const existing = db.vehicles.find((v) => v.id === id);
      if (!existing) return { ok: false, message: 'خودرو یافت نشد.' };

      const key = plateSearchKey(input.plate);
      if (db.vehicles.some((v) => v.id !== id && plateSearchKey(v.plate) === key)) {
        return { ok: false, message: 'خودروی دیگری با این پلاک ثبت شده است.' };
      }

      syncSave(() =>
        apiClient.api.put(`/vehicles/${id}`, {
          plate: input.plate,
          driverName: input.driverName,
          ownerName: input.ownerName,
          cameraAsset: input.cameraAsset,
          gpsAsset: input.gpsAsset,
          active: input.active,
          notes: input.notes,
        }),
      );

      setDb((prev) => ({
        ...prev,
        vehicles: prev.vehicles.map((vehicle) =>
          vehicle.id === id
            ? {
                ...vehicle,
                plate: input.plate,
                driverName: input.driverName.trim(),
                ownerName: input.ownerName.trim(),
                cameraAsset: input.cameraAsset.trim(),
                gpsAsset: input.gpsAsset.trim(),
                active: input.active,
                notes: input.notes.trim(),
              }
            : vehicle,
        ),
        logs: [
          makeLog(
            currentUser,
            'vehicle.update',
            `ویرایش اطلاعات خودرو ${input.driverName.trim()} و به‌روزرسانی شماره اموال تجهیزات`,
            'vehicle',
            id,
          ),
          ...prev.logs,
        ],
      }));

      return { ok: true };
    },
    [currentUser, can, db.vehicles],
  );

  const addInspection = useCallback(
    async (input: NewInspectionInput, audit?: PrimaryInspectionAuditInput): Promise<InspectionResult> => {
      if (!currentUser) return { ok: false, message: 'ابتدا وارد سامانه شوید.' };
      if (!can('inspections.create')) {
        return { ok: false, message: 'شما مجوز ثبت بازرسی را ندارید.' };
      }

      const vehicle = db.vehicles.find((v) => v.id === input.vehicleId);
      if (!vehicle) return { ok: false, message: 'خودرو انتخاب نشده است.' };

      if (!input.recordingStart || !input.recordingEnd) {
        return { ok: false, message: 'تاریخ شروع و پایان ضبط دوربین الزامی است.' };
      }
      if (input.recordingStart > input.recordingEnd) {
        return { ok: false, message: 'تاریخ شروع ضبط نمی‌تواند بعد از تاریخ پایان باشد.' };
      }
      if (!input.inspectedAt) {
        return { ok: false, message: 'تاریخ و ساعت بازرسی الزامی است.' };
      }
      if (dateKeyOfIso(input.inspectedAt) > today) {
        return { ok: false, message: 'تاریخ بازرسی نمی‌تواند در آینده باشد.' };
      }

      const eligibility = inspectionEligibility(vehicle.id, db.inspections, input.inspectedAt);
      const reason = input.reason.trim();
      if (eligibility.reasonRequired && !reason) {
        return {
          ok: false,
          message:
            eligibility.kind === 'duplicate'
              ? 'برای این خودرو امروز بازرسی ثبت شده است؛ ثبت بازرسی دوباره فقط با ذکر دلیل الزامی است.'
              : 'بازرسی پیش از موعد فرارسیده؛ ذکر دلیل الزامی است.',
        };
      }

      const deficient = ([input.camera, input.fireExtinguisher, input.lights] as EquipmentStatus[]).some(
        (status) => status === 'faulty' || status === 'missing',
      );

      const inspection: Inspection = {
        id: createId('ins'),
        vehicleId: vehicle.id,
        plateSnapshot: formatPlate(vehicle.plate),
        driverSnapshot: vehicle.driverName,
        camera: input.camera,
        fireExtinguisher: input.fireExtinguisher,
        lights: input.lights,
        shift: input.shift,
        recordingStart: input.recordingStart,
        recordingEnd: input.recordingEnd,
        inspectedAt: input.inspectedAt,
        inspectorId: currentUser.id,
        inspectorName: currentUser.fullName,
        type: eligibility.reasonRequired ? 'early' : 'regular',
        reason,
        notes: input.notes.trim(),
        result: deficient ? 'failed' : 'passed',
        createdAt: new Date().toISOString(),
      };

      if (dataSource === 'server') {
        try {
          const response = await apiClient.api.post<apiClient.DataResponse & { inspection?: Inspection }>(
            '/inspections',
            {
              id: inspection.id,
              vehicleId: inspection.vehicleId,
              camera: inspection.camera,
              fireExtinguisher: inspection.fireExtinguisher,
              lights: inspection.lights,
              shift: inspection.shift,
              recordingStart: inspection.recordingStart,
              recordingEnd: inspection.recordingEnd,
              inspectedAt: inspection.inspectedAt,
              reason: inspection.reason,
              notes: inspection.notes,
              ...(audit ?? {}),
            },
          );
          setDb(response.data);
          setIsPrimaryAdmin(Boolean(response.isPrimaryAdmin));
          return { ok: true, inspection: response.inspection ?? inspection };
        } catch (error) {
          return { ok: false, message: error instanceof Error ? error.message : 'ثبت بازرسی انجام نشد.' };
        }
      }

      const defectLabels = equipmentDefects(inspection).length;
      setDb((prev) => ({
        ...prev,
        inspections: [inspection, ...prev.inspections],
        logs: [
          makeLog(
            currentUser,
            'inspection.create',
            `ثبت بازرسی ${inspection.type === 'early' ? 'فوق‌العاده' : 'دوره‌ای'} برای ${vehicle.driverName} در شیفت ${
              inspection.shift
            }${defectLabels > 0 ? ` — ${defectLabels} مورد تجهیز معیوب` : ' — همه تجهیزات سالم'}`,
            'inspection',
            inspection.id,
          ),
          ...prev.logs,
        ],
      }));
      return { ok: true, inspection };
    },
    [currentUser, can, db.vehicles, db.inspections, today, dataSource],
  );

  const addUser = useCallback(
    (input: NewUserInput): MutationResult => {
      if (!currentUser) return { ok: false, message: 'ابتدا وارد سامانه شوید.' };
      if (!can('admin.users')) return { ok: false, message: 'شما مجوز مدیریت کاربران را ندارید.' };
      const username = input.username.trim().toLowerCase();
      const email = input.email.trim().toLowerCase();
      if (!input.fullName.trim() || !username || !input.password.trim()) {
        return { ok: false, message: 'نام و نام خانوادگی، نام کاربری و گذرواژه الزامی است.' };
      }
      const check = checkPasswordStrength(input.password);
      if (!check.ok) return { ok: false, message: check.message };
      if (
        db.users.some(
          (u) =>
            u.username.toLowerCase() === username ||
            (email && (u.email || '').toLowerCase() === email),
        )
      ) {
        return { ok: false, message: 'این نام کاربری یا ایمیل قبلاً ثبت شده است.' };
      }
      const user: User = {
        id: createId('usr'),
        username,
        email,
        password: input.password,
        fullName: input.fullName.trim(),
        roleId: input.roleId,
        phone: input.phone.trim(),
        active: input.active,
        createdAt: new Date().toISOString(),
      };
      syncSave(() =>
        apiClient.api.post('/users', {
          id: user.id,
          username: user.username,
          email: user.email,
          password: input.password,
          fullName: user.fullName,
          roleId: user.roleId,
          phone: user.phone,
          active: user.active,
        }),
      );

      setDb((prev) => ({
        ...prev,
        users: [...prev.users, user],
        logs: [
          makeLog(
            currentUser,
            'user.create',
            `ایجاد حساب کاربری برای ${user.fullName} با نقش ${roleLabel(user.roleId)}`,
            'user',
            user.id,
          ),
          ...prev.logs,
        ],
      }));
      return { ok: true };
    },
    [currentUser, can, db.users],
  );

  const updateUser = useCallback(
    (id: string, input: NewUserInput): MutationResult => {
      if (!currentUser) return { ok: false, message: 'ابتدا وارد سامانه شوید.' };
      if (!can('admin.users')) return { ok: false, message: 'شما مجوز مدیریت کاربران را ندارید.' };
      const target = db.users.find((u) => u.id === id);
      if (!target) return { ok: false, message: 'کاربر یافت نشد.' };

      const username = input.username.trim().toLowerCase();
      const email = input.email.trim().toLowerCase();
      if (
        db.users.some(
          (u) =>
            u.id !== id &&
            (u.username.toLowerCase() === username || (email && (u.email || '').toLowerCase() === email)),
        )
      ) {
        return { ok: false, message: 'این نام کاربری یا ایمیل قبلاً ثبت شده است.' };
      }
      if (input.password.trim()) {
        const check = checkPasswordStrength(input.password);
        if (!check.ok) return { ok: false, message: check.message };
      }
      if (id === currentUser.id && (input.roleId !== currentUser.roleId || !input.active)) {
        return { ok: false, message: 'نمی‌توانید نقش یا وضعیت حساب خودتان را تغییر دهید.' };
      }

      syncSave(() =>
        apiClient.api.put(`/users/${id}`, {
          username,
          email,
          password: input.password,
          fullName: input.fullName.trim(),
          roleId: input.roleId,
          phone: input.phone.trim(),
          active: input.active,
        }),
      );

      setDb((prev) => ({
        ...prev,
        users: prev.users.map((user) =>
          user.id === id
            ? {
                ...user,
                fullName: input.fullName.trim(),
                username,
                email,
                password: input.password.trim() ? input.password : user.password,
                roleId: input.roleId,
                phone: input.phone.trim(),
                active: input.active,
              }
            : user,
        ),
        logs: [
          makeLog(
            currentUser,
            'user.update',
            `ویرایش حساب کاربری ${input.fullName.trim()} با نقش ${roleLabel(input.roleId)}`,
            'user',
            id,
          ),
          ...prev.logs,
        ],
      }));
      return { ok: true };
    },
    [currentUser, can, db.users],
  );

  const toggleUserActive = useCallback(
    (id: string): MutationResult => {
      if (!currentUser) return { ok: false, message: 'ابتدا وارد سامانه شوید.' };
      if (!can('admin.users')) return { ok: false, message: 'شما مجوز مدیریت کاربران را ندارید.' };
      if (id === currentUser.id) return { ok: false, message: 'امکان غیرفعال کردن حساب خودتان وجود ندارد.' };
      const target = db.users.find((u) => u.id === id);
      if (!target) return { ok: false, message: 'کاربر یافت نشد.' };

      syncSave(() => apiClient.api.patch(`/users/${id}/active`, { active: !target.active }));

      setDb((prev) => ({
        ...prev,
        users: prev.users.map((user) =>
          user.id === id ? { ...user, active: !user.active } : user,
        ),
        logs: [
          makeLog(
            currentUser,
            'user.update',
            `${target.active ? 'غیرفعال' : 'فعال'} کردن حساب کاربری ${target.fullName}`,
            'user',
            id,
          ),
          ...prev.logs,
        ],
      }));
      return { ok: true };
    },
    [currentUser, can, db.users],
  );

  const setRolePermission = useCallback(
    (roleId: RoleId, permission: Permission, enabled: boolean) => {
      if (!currentUser || !can('admin.roles') || roleId === 'admin') return;
      syncSave(() => apiClient.api.patch(`/roles/${roleId}/permissions`, { permission, enabled }));
      setDb((prev) => {
        const current = prev.permissions[roleId] ?? [];
        const next = enabled
          ? [...current, permission]
          : current.filter((item) => item !== permission);
        return {
          ...prev,
          permissions: { ...prev.permissions, [roleId]: next },
          logs: [
            makeLog(
              currentUser,
              'role.update',
              `${enabled ? 'افزودن' : 'حذف'} دسترسی برای نقش ${roleLabel(roleId)}`,
              'role',
              roleId,
            ),
            ...prev.logs,
          ],
        };
      });
    },
    [currentUser, can, syncSave],
  );

  const logExport = useCallback(
    (description: string) => {
      if (!currentUser) return;
      if (dataSource === 'server') {
        void apiClient.api.log(description).catch(() => undefined);
      }
      setDb((prev) => ({
        ...prev,
        logs: [makeLog(currentUser, 'report.export', description, 'report', createId('rep')), ...prev.logs],
      }));
    },
    [currentUser, dataSource],
  );

  const summaryFor = useCallback(
    (vehicleId: string) => vehicleSummary(vehicleId, db.inspections, today),
    [db.inspections, today],
  );

  const eligibilityFor = useCallback(
    (vehicleId: string, inspectedAt?: string) =>
      inspectionEligibility(vehicleId, db.inspections, inspectedAt ?? new Date().toISOString()),
    [db.inspections],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      settings,
      updateSettings,
      archiveVehicle,
      restoreVehicle,
      serverMode: dataSource === 'server',
      isPrimaryAdmin,
      refreshData,
      mail,
      refreshMail,
      vehicles: db.vehicles,
      inspections: db.inspections,
      users: db.users,
      logs: db.logs,
      rolePermissions: db.permissions,
      currentUser,
      permissions,
      can,
      today,
      login,
      logout,
      addVehicle,
      updateVehicle,
      addInspection,
      addUser,
      updateUser,
      toggleUserActive,
      setRolePermission,
      logExport,
      notify,
      toast,
      summaryFor,
      eligibilityFor,
    }),
    [
      db.vehicles,
      db.inspections,
      db.users,
      db.logs,
      db.permissions,
      currentUser,
      permissions,
      can,
      today,
      login,
      logout,
      addVehicle,
      updateVehicle,
      addInspection,
      addUser,
      updateUser,
      toggleUserActive,
      setRolePermission,
      logExport,
      notify,
      toast,
      summaryFor,
      eligibilityFor,
      settings,
      updateSettings,
      archiveVehicle,
      restoreVehicle,
      dataSource,
      isPrimaryAdmin,
      refreshData,
      mail,
      refreshMail,
    ],
  );

  if (bootState === 'error') {
    return (
      <div className="boot-splash">
        <div className="boot-splash__logo">{settings.logoLetter || 'چ'}</div>
        <div className="boot-error">
          <div className="boot-error__title">سامانه به دیتابیس وصل نشد</div>
          <div className="boot-error__text">{bootMessage}</div>
          <div className="boot-error__text">
            بررسی کنید MySQL روشن باشد، مقادیر <span className="num">DB_*</span> در فایل{' '}
            <span className="num">.env</span> درست باشد و سرور را دوباره اجرا کنید. ساختار دیتابیس هنگام
            روشن‌شدن سرور خودکار ساخته می‌شود؛ اگر باز هم نشد، یک‌بار{' '}
            <span className="num">npm run db:setup</span> را بزنید. جزئیات دقیق در پنجره سرور (ترمینال)
            دیده می‌شود.
          </div>
          <div className="btn-group mt-14" style={{ justifyContent: 'center' }}>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => setBootAttempt((value) => value + 1)}
            >
              تلاش دوباره
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => {
                setDataSource('local');
                setBootState('ready');
              }}
            >
              ادامه با داده‌های محلی
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (bootState === 'checking') {
    return (
      <div className="boot-splash">
        <div className="boot-splash__logo">{settings.logoLetter || 'چ'}</div>
        <div className="boot-splash__text">در حال بررسی سرور و دیتابیس…</div>
      </div>
    );
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error('useApp must be used inside <AppProvider>');
  return context;
}
