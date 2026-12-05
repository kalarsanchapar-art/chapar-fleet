import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppProvider } from './state/AppStore';
import { ToastHost } from './components/ui/ToastHost';
import { RequireAuth } from './components/guards/RequireAuth';
import { RequirePermission } from './components/guards/RequirePermission';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './features/auth/LoginPage';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { VehiclesPage } from './features/vehicles/VehiclesPage';
import { VehicleDetailPage } from './features/vehicles/VehicleDetailPage';
import { InspectionsPage } from './features/inspections/InspectionsPage';
import { InspectionNewPage } from './features/inspections/InspectionNewPage';
import { PlateSearchPage } from './features/plate-search/PlateSearchPage';
import { SchedulePage } from './features/schedule/SchedulePage';
import { ReportsPage } from './features/reports/ReportsPage';
import { MailPage } from './features/mail/MailPage';
import { UsersPage } from './features/admin/UsersPage';
import { RolesPage } from './features/admin/RolesPage';
import { ActivityLogsPage } from './features/admin/ActivityLogsPage';
import { SettingsPage } from './features/admin/SettingsPage';
import { SecurityPage } from './features/security/SecurityPage';
import { GuestEntryPage } from './features/guest/GuestEntryPage';
import { GuestReportPage } from './features/guest/GuestReportPage';
import { GuestRegistrationPage } from './features/guest/GuestRegistrationPage';
import { GuestRegistrationsPage } from './features/guest/GuestRegistrationsPage';
import { BackupsPage } from './features/admin/BackupsPage';
import { ConfidentialInspectionsPage } from './features/admin/ConfidentialInspectionsPage';
import { RequirePrimaryAdmin } from './components/guards/RequirePrimaryAdmin';
import { useApp } from './state/AppStore';

function HomeRoute() {
  const { can } = useApp();
  return can('dashboard.view') ? <DashboardPage /> : <Navigate to="/security" replace />;
}

function AppRoutes() {
  return (
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route
            element={
              <RequireAuth>
                <AppShell />
              </RequireAuth>
            }
          >
            <Route index element={<HomeRoute />} />
            <Route
              path="vehicles"
              element={
                <RequirePermission permission="vehicles.view">
                  <VehiclesPage />
                </RequirePermission>
              }
            />
            <Route
              path="vehicles/:id"
              element={
                <RequirePermission permission="vehicles.view">
                  <VehicleDetailPage />
                </RequirePermission>
              }
            />
            <Route
              path="inspections"
              element={
                <RequirePermission permission="inspections.view">
                  <InspectionsPage />
                </RequirePermission>
              }
            />
            <Route
              path="inspections/new"
              element={
                <RequirePermission permission="inspections.create">
                  <InspectionNewPage />
                </RequirePermission>
              }
            />
            <Route
              path="plate-search"
              element={
                <RequirePermission permission="plate.view">
                  <PlateSearchPage />
                </RequirePermission>
              }
            />
            <Route
              path="schedule"
              element={
                <RequirePermission permission="schedule.view">
                  <SchedulePage />
                </RequirePermission>
              }
            />
            <Route
              path="reports"
              element={
                <RequirePermission permission="reports.view">
                  <ReportsPage />
                </RequirePermission>
              }
            />
            <Route
              path="mail"
              element={
                <RequirePermission permission="mail.view">
                  <MailPage />
                </RequirePermission>
              }
            />
            <Route
              path="security"
              element={
                <RequirePermission permission="security.view">
                  <SecurityPage />
                </RequirePermission>
              }
            />
            <Route
              path="guest/visits"
              element={
                <RequirePermission permission="guest.view">
                  <GuestReportPage />
                </RequirePermission>
              }
            />
            <Route
              path="guest/registrations"
              element={
                <RequirePermission permission="guest.registrations.manage">
                  <GuestRegistrationsPage />
                </RequirePermission>
              }
            />
            <Route
              path="admin/backups"
              element={
                <RequirePermission permission="admin.backup">
                  <RequirePrimaryAdmin>
                    <BackupsPage />
                  </RequirePrimaryAdmin>
                </RequirePermission>
              }
            />
            <Route
              path="admin/confidential-inspections"
              element={
                <RequirePrimaryAdmin>
                  <ConfidentialInspectionsPage />
                </RequirePrimaryAdmin>
              }
            />
            <Route
              path="admin/users"
              element={
                <RequirePermission permission="admin.users">
                  <UsersPage />
                </RequirePermission>
              }
            />
            <Route
              path="admin/roles"
              element={
                <RequirePermission permission="admin.roles">
                  <RolesPage />
                </RequirePermission>
              }
            />
            <Route
              path="admin/logs"
              element={
                <RequirePermission permission="admin.logs">
                  <ActivityLogsPage />
                </RequirePermission>
              }
            />
            <Route
              path="admin/settings"
              element={
                <RequirePermission permission="admin.settings">
                  <SettingsPage />
                </RequirePermission>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
  );
}

/* صفحه عمومی مهمان بیرون از AppProvider است؛ وضعیت راه‌اندازی و پیام‌های داخلی سامانه به مهمان نشان داده نمی‌شود. */
function Root() {
  const { pathname } = useLocation();
  if (pathname === '/guest') return <GuestEntryPage />;
  if (pathname === '/guest-registration') return <GuestRegistrationPage />;
  return (
    <AppProvider>
      <AppRoutes />
      <ToastHost />
    </AppProvider>
  );
}

export default function App() {
  return (
    <HashRouter>
      <Root />
    </HashRouter>
  );
}
