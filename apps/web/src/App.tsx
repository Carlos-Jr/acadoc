import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { createQueryClient } from './api/queryClient';
import { AuthProvider } from './app/AuthContext';
import { EditorPage } from './app/EditorPage';
import { LoginPage } from './app/LoginPage';
import { ProjectsPage } from './app/ProjectsPage';
import { AdminUsersPage } from './app/AdminUsersPage';
import { AdminSettingsPage } from './app/AdminSettingsPage';
import { RequireAdmin, RequireAuth } from './app/guards';
import { CommandSurface } from './app/CommandSurface';
import { UpdateGate } from './app/UpdateGate';
import { ToastProvider } from './ui';

const queryClient = createQueryClient();

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <AuthProvider>
            <CommandSurface />
            <UpdateGate />
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route element={<RequireAuth />}>
                <Route path="/" element={<ProjectsPage />} />
                <Route path="/projeto/:id" element={<EditorPage />} />
              </Route>
              <Route element={<RequireAdmin />}>
                <Route path="/admin/usuarios" element={<AdminUsersPage />} />
                <Route path="/admin/configuracoes" element={<AdminSettingsPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
