import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = read('../src/App.tsx');
const sidebar = read('../src/components/layout/Sidebar.tsx');
const permissions = read('../src/lib/permissions.ts');
const serverPermissions = read('./permissions.mjs');
const server = read('./index.mjs');
const api = read('../src/lib/api.ts');
const schema = read('./schema.sql');
const backups = read('./backups.mjs');
const manualGuestSql = read('../samples/guest-visits-manual.sql');
const migrations = read('./migrate.mjs');

function routeBlock(path) {
  const escaped = path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return server.match(new RegExp(`app\\.(?:get|post|put|patch|delete)\\(\\s*['\"]${escaped}['\"][\\s\\S]*?\\n\\);`))?.[0] || '';
}

test('all primary system pages remain routed and present in the navigation', () => {
  assert.ok(app.includes('<Route index element={<HomeRoute />} />'), 'missing dashboard route');
  assert.ok(app.includes('return can(\'dashboard.view\') ? <DashboardPage />'), 'missing dashboard component');
  assert.ok(sidebar.includes("to: '/', label: 'داشبورد'"), 'missing dashboard navigation item');

  const pages = [
    ['vehicles', 'VehiclesPage', '/vehicles'],
    ['inspections', 'InspectionsPage', '/inspections'],
    ['inspections/new', 'InspectionNewPage', '/inspections/new'],
    ['plate-search', 'PlateSearchPage', '/plate-search'],
    ['schedule', 'SchedulePage', '/schedule'],
    ['reports', 'ReportsPage', '/reports'],
    ['mail', 'MailPage', '/mail'],
    ['security', 'SecurityPage', '/security'],
    ['guest/visits', 'GuestReportPage', '/guest/visits'],
    ['guest/registrations', 'GuestRegistrationsPage', '/guest/registrations'],
    ['admin/users', 'UsersPage', '/admin/users'],
    ['admin/roles', 'RolesPage', '/admin/roles'],
    ['admin/logs', 'ActivityLogsPage', '/admin/logs'],
    ['admin/settings', 'SettingsPage', '/admin/settings'],
    ['admin/backups', 'BackupsPage', '/admin/backups'],
    ['admin/confidential-inspections', 'ConfidentialInspectionsPage', '/admin/confidential-inspections'],
  ];

  for (const [path, component, link] of pages) {
    assert.ok(app.includes(`path="${path}"`), `missing router path: ${path}`);
    assert.ok(app.includes(`<${component} />`), `missing page component: ${component}`);
    assert.ok(sidebar.includes(`to: '${link}'`), `missing navigation item: ${link}`);
  }
});

test('security and administrative APIs remain registered with authentication and access checks', () => {
  const protectedRoutes = [
    ['/api/security/bootstrap', 'security.view'],
    ['/api/security/alerts', 'security.view'],
    ['/api/security/vehicle-search', 'security.view'],
    ['/api/security/events', 'security.view'],
    ['/api/security/violations', 'security.violations.manage'],
    ['/api/security/lines', 'security.lines.manage'],
    ['/api/security/shifts', 'security.lines.manage'],
    ['/api/security/events/:id/attachments', 'security.events.manage'],
    ['/api/security/violations/:id/attachments', 'security.violations.manage'],
    ['/api/security/attachments/:id', 'security.view'],
    ['/api/guest/visits', 'guest.view'],
    ['/api/guest/visits/:id/exit', 'guest.exit'],
    ['/api/guest/registrations', 'guest.registrations.manage'],
    ['/api/guest/registrations/:id', 'guest.registrations.manage'],
    ['/api/guest/registrations/:id/status', 'guest.registrations.manage'],
    ['/api/admin/backups', 'admin.backup'],
  ];

  for (const [path, permission] of protectedRoutes) {
    const block = routeBlock(path);
    assert.ok(block, `missing API route: ${path}`);
    assert.ok(block.includes('authenticate'), `route is not authenticated: ${path}`);
    assert.ok(block.includes(`requirePermission('${permission}')`), `missing ${permission} check: ${path}`);
  }

  for (const path of [
    '/api/admin/inspections',
    '/api/admin/inspection-audit',
    '/api/admin/inspections/:id',
    '/api/admin/inspections/:id/delete',
    '/api/admin/inspections/:id/restore',
    '/api/vehicles/:id/photos',
    '/api/vehicles/:id/photo',
  ]) {
    assert.ok(routeBlock(path), `missing API route: ${path}`);
  }
});

test('MySQL schema retains fleet, inspection, security, administration and mail tables', () => {
  const tables = [
    'users', 'vehicles', 'inspections', 'activity_logs', 'admin_audit_logs',
    'role_permissions', 'app_settings', 'mail_accounts', 'security_lines',
    'security_shifts', 'security_gate_events', 'security_violations',
    'internal_notifications', 'vehicle_photos', 'security_attachments', 'guest_visits',
  ];

  for (const table of tables) {
    assert.ok(schema.includes(`CREATE TABLE IF NOT EXISTS ${table} (`), `missing MySQL table: ${table}`);
  }
  assert.doesNotMatch(`${schema}\n${migrations}`, /\b(?:DROP|TRUNCATE)\s+(?:TABLE|DATABASE)\b/i);
});

test('security permissions and the guard role remain aligned between client and server', () => {
  for (const permission of [
    'security.view',
    'security.events.manage',
    'security.lines.manage',
    'security.violations.manage',
    'guest.registrations.manage',
  ]) {
    assert.ok(permissions.includes(`'${permission}'`), `client missing ${permission}`);
    assert.ok(serverPermissions.includes(`'${permission}'`), `server missing ${permission}`);
  }

  assert.ok(permissions.includes("id: 'guard'"));
  assert.ok(serverPermissions.includes("'guard'"));
});


test('guest entry is public and outside sign-in, while other guest APIs stay protected', () => {
  assert.ok(app.includes("if (pathname === '/guest') return <GuestEntryPage />;"), 'missing public guest entry route');
  assert.ok(app.indexOf("pathname === '/guest'") < app.indexOf('<AppProvider>'), 'guest entry must render before the app state provider');
  assert.ok(app.includes("if (pathname === '/guest-registration') return <GuestRegistrationPage />;"), 'missing public guest registration route');
  const guestEntry = read('../src/features/guest/GuestEntryPage.tsx');
  const guestRegistration = read('../src/features/guest/GuestRegistrationPage.tsx');
  assert.doesNotMatch(guestEntry, /useApp/, 'public guest page must not depend on app state');
  assert.doesNotMatch(guestRegistration, /useApp/, 'public guest registration must not depend on app state');
  assert.match(api, /if \(options\.includeToken !== false && token\) headers\.Authorization/);
  assert.match(api, /guestInfo\(\): Promise<GuestEntryInfo> \{\s*return request<GuestEntryInfo>\('\/public\/guest-info', \{\}, \{ includeToken: false \}\);/);
  assert.match(api, /submitGuestEntry\([\s\S]*?\{ includeToken: false \}\);/);

  assert.match(api, /submitGuestRegistration\([\s\S]*?\{ includeToken: false \}\);/);

  for (const path of ['/api/public/guest-info', '/api/public/guest-entry', '/api/public/guest-registration']) {
    const block = routeBlock(path);
    assert.ok(block, `missing public API route: ${path}`);
    assert.ok(!block.includes('authenticate'), `public route must not require sign-in: ${path}`);
    assert.doesNotMatch(block, /requirePermission|requireAnyPermission/, `public route has a permission check: ${path}`);
  }
});


/**
 * خطای نگارشی در ماژول‌های سرور فقط موقع بالا آمدن سرور دیده می‌شود؛
 * این آزمون پیش از ساخت ایمیج آن را می‌گیرد تا نسخه سالم روی سرور نرود.
 */
test('server modules parse without syntax errors', () => {
  const modules = [
    'index.mjs',
    'guest-repository.mjs',
    'guest-registration-repository.mjs',
    'guest-registration-validation.mjs',
    'guest-plate.mjs',
    'repository.mjs',
    'security-repository.mjs',
    'admin-management.mjs',
    'permissions.mjs',
    'migrate.mjs',
    'backups.mjs',
  ];

  for (const module of modules) {
    execFileSync(process.execPath, ['--check', fileURLToPath(new URL(module, import.meta.url))], {
      stdio: 'pipe',
    });
  }
});


/**
 * سازگاری Migration: فقط تغییرات افزایشی مجاز است. هر CREATE باید IF NOT EXISTS باشد،
 * و هیچ دستور مخرب روی داده‌های موجود در schema یا Migration نباشد.
 */
test('schema and migrations are additive: IF NOT EXISTS only, no destructive statements', () => {
  const creates = [...schema.matchAll(/CREATE TABLE\s+(IF NOT EXISTS\s+)?(\w+)/gi)];
  assert.ok(creates.length > 0, 'schema has no CREATE TABLE statements');
  for (const match of creates) {
    assert.ok(match[1], `CREATE TABLE ${match[2]} must use IF NOT EXISTS`);
  }

  const combined = `${schema}\n${migrations}`;
  assert.doesNotMatch(combined, /\bDROP\s+(TABLE|DATABASE|COLUMN|INDEX|KEY)\b/i);
  assert.doesNotMatch(combined, /\bTRUNCATE\b/i);
  assert.doesNotMatch(combined, /\bDELETE\s+FROM\b/i);
  assert.doesNotMatch(combined, /\bRENAME\s+(TABLE|COLUMN)\b/i);
  assert.doesNotMatch(combined, /\bMODIFY\s+COLUMN\b/i);
  assert.doesNotMatch(combined, /\bCHANGE\s+COLUMN\b/i);
});



test('manual guest SQL exactly matches the additive guest table in the schema', () => {
  const statement = (source) => source.match(
    /CREATE TABLE IF NOT EXISTS guest_visits\s*\([\s\S]*?\)\s*ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;/i,
  )?.[0].replace(/\s+/g, ' ').trim();
  const schemaTable = statement(schema);
  const manualTable = statement(manualGuestSql);

  assert.ok(schemaTable, 'guest_visits table is missing from the application schema');
  assert.ok(manualTable, 'manual SQL must create guest_visits with IF NOT EXISTS');
  assert.equal(manualTable, schemaTable, 'manual SQL must match the application schema exactly');

  const manualStatements = manualGuestSql.replace(/^\s*--.*$/gm, '').split(';').map((sql) => sql.trim()).filter(Boolean);
  assert.equal(manualStatements.length, 1, 'manual SQL must contain only one statement');
  assert.match(manualStatements[0], /^CREATE TABLE IF NOT EXISTS guest_visits\b/i);
});



test('guest registration requests use a separate additive table and preserve existing visit records', () => {
  assert.match(schema, /CREATE TABLE IF NOT EXISTS guest_registration_requests\s*\(/i);
  assert.match(schema, /national_id CHAR\(10\) NOT NULL/);
  assert.match(schema, /pending_key VARCHAR\(32\) NULL/);
  assert.match(schema, /UNIQUE KEY uq_guest_registration_pending \(pending_key\)/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS guest_visits\s*\(/i);
  assert.match(backups, /\['guest_registration_requests', 'id'\]/);
  assert.doesNotMatch(schema, /\b(?:DROP|TRUNCATE|DELETE FROM)\b/i);
});
