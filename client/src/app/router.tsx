import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, Outlet, ScrollRestoration, useLocation } from 'react-router-dom';
import { Spinner } from '@/components/ui';
import { AppLayout } from '@/components/layout/AppLayout';
import { useAuth } from '@/features/auth/AuthContext';
import LoginPage from '@/features/auth/LoginPage';

const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'));
const DataSourcesPage = lazy(() => import('@/features/data-sources/DataSourcesPage'));
const RulesPage = lazy(() => import('@/features/validation-rules/RulesPage'));
const JobsPage = lazy(() => import('@/features/reconciliation/JobsPage'));
const JobDetailPage = lazy(() => import('@/features/reconciliation/JobDetailPage'));
const ExceptionsPage = lazy(() => import('@/features/exceptions/ExceptionsPage'));
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage'));
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'));

function FullScreenLoader() {
  return <div className="grid min-h-screen place-items-center"><Spinner label="Loading workspace…" /></div>;
}

function RequireAuth() {
  const { user, initializing } = useAuth();
  const location = useLocation();
  if (initializing) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return (
    <AppLayout>
      <ScrollRestoration />
      <Suspense fallback={<Spinner className="py-32" label="Loading…" />}>
        <Outlet />
      </Suspense>
    </AppLayout>
  );
}

function PublicOnly() {
  const { user, initializing } = useAuth();
  if (initializing) return <FullScreenLoader />;
  return user ? <Navigate to="/" replace /> : <Outlet />;
}

export const router = createBrowserRouter([
  { element: <PublicOnly />, children: [{ path: '/login', element: <LoginPage /> }] },
  {
    element: <RequireAuth />,
    children: [
      { path: '/', element: <DashboardPage /> },
      { path: '/data-sources', element: <DataSourcesPage /> },
      { path: '/validation-rules', element: <RulesPage /> },
      { path: '/reconciliation', element: <JobsPage /> },
      { path: '/reconciliation/:jobId', element: <JobDetailPage /> },
      { path: '/exceptions', element: <ExceptionsPage /> },
      { path: '/reports', element: <ReportsPage /> },
      { path: '/settings', element: <SettingsPage /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);
