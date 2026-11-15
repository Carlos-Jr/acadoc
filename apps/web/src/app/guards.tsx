import type { ReactNode } from 'react';
import { Navigate, Outlet } from 'react-router';
import { useAuth } from './AuthContext';
import { LoadingScreen } from './LoadingScreen';

export function RequireAuth({ children }: { children?: ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <LoadingScreen label="Verificando sua sessão…" />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children ?? <Outlet />}</>;
}

export function RequireAdmin({ children }: { children?: ReactNode }) {
  const { user, isLoading, isAdmin } = useAuth();
  if (isLoading) return <LoadingScreen label="Verificando sua sessão…" />;
  if (!user) return <Navigate to="/login" replace />;
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children ?? <Outlet />}</>;
}
