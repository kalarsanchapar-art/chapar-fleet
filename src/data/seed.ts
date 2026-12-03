import type {
  ActivityLog,
  Database,
  EquipmentStatus,
  Inspection,
  Shift,
  User,
  Vehicle,
} from '../types';
import { DEFAULT_ROLE_PERMISSIONS } from '../lib/permissions';
import { DEFAULT_SETTINGS } from '../lib/settings';
import { addDaysKey, todayKey } from '../lib/dates';
import { formatPlate } from '../lib/plates';

export const DB_VERSION = 1;

/* Deterministic PRNG so the demo dataset looks the same on every first load. */
function mulberry32(seed: number): () => number {
  let a = seed;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isoAt(dateKey: string, hour: number, minute: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d, hour, minute, 0, 0).toISOString();
}

const USERS_SEED: Omit<User, 'createdAt' | 'active'>[] = [
  {
    id: 'usr-admin',
    username: 'admin',
    email: 's.ahmadi@chapar.ir',
    password: 'admin1234',
    fullName: 'سارا احمدی',
    roleId: 'admin',
    phone: '۰۹۱۲ ۰۰۰ ۱۱۲۲',
  },
  {
    id: 'usr-manager',
    username: 'manager',
    email: 'k.sohrabi@chapar.ir',
    password: 'manager1234',
    fullName: 'کاوه سهرابی',
    roleId: 'manager',
    phone: '۰۹۱۳ ۰۰۰ ۲۲۳۳',
  },
  {
    id: 'usr-inspector',
    username: 'inspector',
    email: 'm.farahani@chapar.ir',
    password: 'inspector1234',
    fullName: 'میلاد فراهانی',
    roleId: 'inspector',
    phone: '۰۹۱۴ ۰۰۰ ۳۳۴۴',
  },
  {
    id: 'usr-inspector2',
    username: 'inspector2',
    email: 'n.shams@chapar.ir',
    password: 'inspector2345',
    fullName: 'نگین شمس',
    roleId: 'inspector',
    phone: '۰۹۱۵ ۰۰۰ ۴۴۵۵',
  },
  {
    id: 'usr-viewer',
    username: 'viewer',
    email: 'h.amini@chapar.ir',
    password: 'viewer1234',
    fullName: 'حسین امینی',
    roleId: 'viewer',
    phone: '۰۹۱۶ ۰۰۰ ۵۵۶۶',
  },
];

interface VehicleSeedRow {
  plate: [string, string, string, string];
  driver: string;
  owner: string;
  cam: string;
  gps: string;
  active?: boolean;
  notes?: string;
}

const VEHICLE_SEED: VehicleSeedRow[] = [
  { plate: ['12', 'ب', '345', '11'], driver: 'علی رضایی', owner: 'شرکت کالا رسان چاپار', cam: 'CAM-1402-0117', gps: 'GPS-1402-0117' },
  { plate: ['22', 'ج', '148', '22'], driver: 'محمد حسینی', owner: 'شرکت کالا رسان چاپار', cam: 'CAM-1402-0124', gps: 'GPS-1402-0124' },
  { plate: ['33', 'د', '907', '33'], driver: 'حسین کریمی', owner: 'تعاونی باربری البرز', cam: 'CAM-1402-0131', gps: 'GPS-1402-0131' },
  { plate: ['44', 'س', '562', '44'], driver: 'رضا محمدی', owner: 'شرکت پخش پارس', cam: 'CAM-1402-0138', gps: 'GPS-1402-0138' },
  { plate: ['55', 'ص', '214', '55'], driver: 'مهدی صادقی', owner: 'شرکت کالا رسان چاپار', cam: 'CAM-1402-0142', gps: 'GPS-1402-0142' },
  { plate: ['66', 'ط', '780', '66'], driver: 'امیر قاسمی', owner: 'باربری سریع‌السیر نور', cam: 'CAM-1402-0149', gps: 'GPS-1402-0149' },
  { plate: ['77', 'ق', '333', '77'], driver: 'سعید نوری', owner: 'تعاونی باربری البرز', cam: 'CAM-1402-0156', gps: 'GPS-1402-0156' },
  { plate: ['88', 'ل', '615', '88'], driver: 'مجید اکبری', owner: 'شرکت پخش پارس', cam: 'CAM-1402-0163', gps: 'GPS-1402-0163' },
  { plate: ['29', 'م', '402', '10'], driver: 'فرهاد موسوی', owner: 'شرکت کالا رسان چاپار', cam: 'CAM-1402-0170', gps: 'GPS-1402-0170' },
  { plate: ['36', 'ن', '871', '12'], driver: 'بهرام شریفی', owner: 'محمد شریفی', cam: 'CAM-1402-0177', gps: 'GPS-1402-0177' },
  { plate: ['42', 'و', '259', '29'], driver: 'یوسف حیدری', owner: 'باربری سریع‌السیر نور', cam: 'CAM-1402-0184', gps: 'GPS-1402-0184' },
  { plate: ['53', 'ه', '634', '53'], driver: 'کامران جعفری', owner: 'شرکت کالا رسان چاپار', cam: 'CAM-1402-0191', gps: 'GPS-1402-0191' },
  { plate: ['68', 'ی', '118', '68'], driver: 'ناصر بابایی', owner: 'تعاونی باربری البرز', cam: 'CAM-1402-0198', gps: 'GPS-1402-0198' },
  { plate: ['74', 'ب', '596', '74'], driver: 'اسماعیل رحیمی', owner: 'شرکت پخش پارس', cam: 'CAM-1402-0205', gps: 'GPS-1402-0205' },
  { plate: ['82', 'ج', '743', '82'], driver: 'حمید طاهری', owner: 'شرکت کالا رسان چاپار', cam: 'CAM-1402-0212', gps: 'GPS-1402-0212' },
  { plate: ['91', 'د', '328', '91'], driver: 'ابوالفضل مرادی', owner: 'باربری سریع‌السیر نور', cam: 'CAM-1402-0219', gps: 'GPS-1402-0219' },
  { plate: ['19', 'س', '460', '19'], driver: 'صابر یوسفی', owner: 'رضا یوسفی', cam: 'CAM-1402-0226', gps: 'GPS-1402-0226' },
  { plate: ['27', 'ص', '885', '27'], driver: 'وحید زمانی', owner: 'تعاونی باربری البرز', cam: 'CAM-1402-0233', gps: 'GPS-1402-0233' },
  { plate: ['31', 'ط', '172', '31'], driver: 'کیوان ابراهیمی', owner: 'شرکت کالا رسان چاپار', cam: 'CAM-1402-0240', gps: 'GPS-1402-0240' },
  { plate: ['45', 'ق', '649', '45'], driver: 'شهاب نوروزی', owner: 'شرکت پخش پارس', cam: 'CAM-1402-0247', gps: 'GPS-1402-0247' },
  { plate: ['58', 'ل', '293', '58'], driver: 'مهران اردبیلی', owner: 'باربری سریع‌السیر نور', cam: 'CAM-1402-0254', gps: 'GPS-1402-0254' },
  {
    plate: ['63', 'م', '517', '63'],
    driver: 'جواد سلطانی',
    owner: 'تعاونی باربری البرز',
    cam: 'CAM-1402-0261',
    gps: 'GPS-1402-0261',
    active: false,
    notes: 'خودرو در تعمیرگاه مرکزی است؛ تا اطلاع ثانوی از چرخه بازرسی خارج شده.',
  },
];

const INSPECTORS = [
  { id: 'usr-inspector', name: 'میلاد فراهانی' },
  { id: 'usr-inspector2', name: 'نگین شمس' },
  { id: 'usr-manager', name: 'کاوه سهرابی' },
];

const CYCLE_OFFSETS = [-35, -28, -21, -14, -7, 0];

/** A standing defect on the latest inspection of a few vehicles. */
const DEFECTS: Record<number, { key: 'camera' | 'fireExtinguisher' | 'lights'; status: EquipmentStatus }> = {
  2: { key: 'camera', status: 'faulty' },
  5: { key: 'fireExtinguisher', status: 'missing' },
  7: { key: 'fireExtinguisher', status: 'faulty' },
  11: { key: 'lights', status: 'faulty' },
  16: { key: 'camera', status: 'faulty' },
  20: { key: 'lights', status: 'missing' },
};

const EARLY_REASONS = [
  'بازرسی پیش از موعد به درخواست مدیر ناوگان پس از تعمیر تجهیزات.',
  'بازرسی زودهنگام پیش از اعزام بار به مقصد شیراز.',
  'بازرسی پیش از موعد پس از گزارش خرابی دوربین توسط راننده.',
];

function buildVehicles(today: string): Vehicle[] {
  return VEHICLE_SEED.map((row, index) => {
    const createdAt = isoAt(addDaysKey(today, -(120 - index * 4)), 9, 30);
    return {
      id: `veh-${String(index + 1).padStart(3, '0')}`,
      plate: {
        left: row.plate[0],
        letter: row.plate[1],
        right: row.plate[2],
        region: row.plate[3],
      },
      driverName: row.driver,
      ownerName: row.owner,
      cameraAsset: row.cam,
      gpsAsset: row.gps,
      active: row.active !== false,
      notes: row.notes ?? '',
      createdAt,
      createdBy: 'سارا احمدی',
    };
  });
}

function pickShift(rnd: () => number): Shift {
  const value = rnd();
  if (value < 0.6) return 'A';
  if (value < 0.9) return 'B';
  return 'C';
}

function hourForShift(shift: Shift, rnd: () => number): number {
  if (shift === 'A') return 6 + Math.floor(rnd() * 7);
  if (shift === 'B') return 14 + Math.floor(rnd() * 7);
  return rnd() < 0.5 ? 22 + Math.floor(rnd() * 2) : Math.floor(rnd() * 5);
}

function buildInspections(vehicles: Vehicle[], today: string): Inspection[] {
  const all: Inspection[] = [];

  vehicles.forEach((vehicle, index) => {
    const rnd = mulberry32(1000 + index * 37);
    const history: Inspection[] = [];

    CYCLE_OFFSETS.forEach((offset, cycleIndex) => {
      const isLastCycle = cycleIndex === CYCLE_OFFSETS.length - 1;
      let performed: boolean;
      if (isLastCycle) performed = index < 9;
      else if (offset === -7) performed = index % 5 !== 4;
      else performed = rnd() > 0.1;
      if (!performed) return;

      const dateKey = addDaysKey(today, offset);
      const shift = pickShift(rnd);
      const inspectedAt = isoAt(dateKey, hourForShift(shift, rnd), Math.floor(rnd() * 60));
      const inspector = INSPECTORS[Math.floor(rnd() * INSPECTORS.length)];
      const isEarly = !isLastCycle && rnd() < 0.08;

      history.push({
        id: `ins-${String(index + 1).padStart(3, '0')}-${cycleIndex}`,
        vehicleId: vehicle.id,
        plateSnapshot: formatPlate(vehicle.plate),
        driverSnapshot: vehicle.driverName,
        camera: 'ok',
        fireExtinguisher: 'ok',
        lights: 'ok',
        shift,
        recordingStart: addDaysKey(dateKey, -(4 + Math.floor(rnd() * 8))),
        recordingEnd: addDaysKey(dateKey, -Math.floor(rnd() * 3)),
        inspectedAt,
        inspectorId: inspector.id,
        inspectorName: inspector.name,
        type: isEarly ? 'early' : 'regular',
        reason: isEarly ? EARLY_REASONS[Math.floor(rnd() * EARLY_REASONS.length)] : '',
        notes: '',
        result: 'passed',
        createdAt: inspectedAt,
      });
    });

    history.sort((a, b) => new Date(a.inspectedAt).getTime() - new Date(b.inspectedAt).getTime());

    const defect = DEFECTS[index];
    if (defect && history.length > 0) {
      const latest = history[history.length - 1];
      latest[defect.key] = defect.status;
      latest.result = 'failed';
      latest.notes = 'تجهیز معیوب شناسایی و برای تعمیر به واحد فنی ارجاع شد.';
    }

    all.push(...history);
  });

  return all.sort((a, b) => new Date(b.inspectedAt).getTime() - new Date(a.inspectedAt).getTime());
}

function buildLogs(vehicles: Vehicle[], inspections: Inspection[], today: string): ActivityLog[] {
  const logs: ActivityLog[] = [];

  inspections.slice(0, 70).forEach((inspection) => {
    const at = new Date(new Date(inspection.inspectedAt).getTime() + 60 * 1000).toISOString();
    logs.push({
      id: `log-${inspection.id}`,
      at,
      userId: inspection.inspectorId,
      userName: inspection.inspectorName,
      action: 'inspection.create',
      description: `ثبت بازرسی ${
        inspection.type === 'early' ? 'فوق‌العاده' : 'دوره‌ای'
      } برای پلاک ${inspection.plateSnapshot} در ${inspection.shift === 'A' ? 'شیفت A' : inspection.shift === 'B' ? 'شیفت B' : 'شیفت C'}`,
      entityType: 'inspection',
      entityId: inspection.id,
    });
  });

  vehicles.slice(0, 6).forEach((vehicle, index) => {
    logs.push({
      id: `log-vehicle-${vehicle.id}`,
      at: vehicle.createdAt,
      userId: 'usr-admin',
      userName: 'سارا احمدی',
      action: 'vehicle.create',
      description: `ثبت خودرو جدید با پلاک ${formatPlate(vehicle.plate)} به نام راننده ${vehicle.driverName}`,
      entityType: 'vehicle',
      entityId: vehicle.id,
    });
  });

  logs.push({
    id: 'log-role-1',
    at: isoAt(addDaysKey(today, -4), 11, 12),
    userId: 'usr-admin',
    userName: 'سارا احمدی',
    action: 'role.update',
    description: 'به‌روزرسانی دسترسی‌های نقش «بازرس خودرو» و افزودن مجوز مشاهده برنامه بازرسی',
    entityType: 'role',
    entityId: 'inspector',
  });

  logs.push({
    id: 'log-user-1',
    at: isoAt(addDaysKey(today, -9), 10, 5),
    userId: 'usr-admin',
    userName: 'سارا احمدی',
    action: 'user.create',
    description: 'ایجاد حساب کاربری جدید برای نگین شمس با نقش بازرس خودرو',
    entityType: 'user',
    entityId: 'usr-inspector2',
  });

  return logs.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
}

export function createSeedDatabase(): Database {
  const today = todayKey();
  const vehicles = buildVehicles(today);
  const inspections = buildInspections(vehicles, today);
  const users: User[] = USERS_SEED.map((user, index) => ({
    ...user,
    active: true,
    createdAt: isoAt(addDaysKey(today, -(150 - index * 10)), 8, 45),
  }));

  return {
    version: DB_VERSION,
    settings: { ...DEFAULT_SETTINGS },
    vehicles,
    inspections,
    users,
    logs: buildLogs(vehicles, inspections, today),
    permissions: {
      admin: [...DEFAULT_ROLE_PERMISSIONS.admin],
      manager: [...DEFAULT_ROLE_PERMISSIONS.manager],
      inspector: [...DEFAULT_ROLE_PERMISSIONS.inspector],
      viewer: [...DEFAULT_ROLE_PERMISSIONS.viewer],
      guard: [...DEFAULT_ROLE_PERMISSIONS.guard],
    },
    seededAt: new Date().toISOString(),
  };
}
