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
const schema = read('./schema.sql');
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
  ]) {
    assert.ok(permissions.includes(`'${permission}'`), `client missing ${permission}`);
    assert.ok(serverPermissions.includes(`'${permission}'`), `server missing ${permission}`);
  }

  assert.ok(permissions.includes("id: 'guard'"));
  assert.ok(serverPermissions.includes("'guard'"));
});


test('guest entry is public and outside sign-in, while other guest APIs stay protected', () => {
  assert.ok(app.includes('<Route path="/guest" element={<GuestEntryPage />} />'), 'missing public guest entry route');
  assert.ok(app.indexOf('path="/guest"') < app.indexOf('<RequireAuth>'), 'guest entry must sit outside the signed-in shell');

  for (const path of ['/api/public/guest-info', '/api/public/guest-entry']) {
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
