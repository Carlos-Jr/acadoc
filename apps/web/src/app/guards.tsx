import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useAuth } from './AuthContext';
import { LoadingScreen } from './LoadingScreen';
import { loginPathWithReturn } from './returnPath';
import { t } from '@editmytex/shared';

export function RequireAuth({ children }: { children?: ReactNode }) {
  const { user, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <LoadingScreen label={t('Verificando sua sessão…')} />;
  if (!user) {
    return <Navigate to={loginPathWithReturn(location.pathname, location.search)} replace />;
  }
  return <>{children ?? <Outlet />}</>;
}

export function RequireAdmin({ children }: { children?: ReactNode }) {
  const { user, isLoading, isAdmin } = useAuth();
  const location = useLocation();
  if (isLoading) return <LoadingScreen label={t('Verificando sua sessão…')} />;
  if (!user) {
    return <Navigate to={loginPathWithReturn(location.pathname, location.search)} replace />;
  }
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children ?? <Outlet />}</>;
}
