import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router';
import type { User } from '@editmytex/shared';
import { UNAUTHORIZED_EVENT } from '../api/client';
import { useMe } from '../api/hooks';
import { useProjectData } from '../editor/projectStore';
import { loginPathWithReturn } from './returnPath';
import { t } from '@editmytex/shared';

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  isAdmin: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Limpa os dados em memória que pertenciam à sessão encerrada. */
export function clearSessionState(): void {
  useProjectData.getState().clear();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data, isLoading } = useMe();
  const client = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const redirecting = useRef(false);

  // Qualquer 401 da API fora do login encerra a sessão local e leva ao login
  // guardando a rota atual para retornar depois de entrar.
  useEffect(() => {
    const onUnauthorized = () => {
      if (location.pathname.startsWith('/login')) return;
      if (redirecting.current) return;
      redirecting.current = true;
      client.clear();
      clearSessionState();
      navigate(loginPathWithReturn(location.pathname, location.search), { replace: true });
      window.setTimeout(() => {
        redirecting.current = false;
      }, 0);
    };

    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [client, location.pathname, location.search, navigate]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user: data ?? null,
      isLoading,
      isAdmin: data?.role === 'admin',
    }),
    [data, isLoading],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error(t('useAuth precisa estar dentro de AuthProvider.'));
  return context;
}
