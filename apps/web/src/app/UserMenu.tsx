import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ChevronDown, KeyRound, LogOut, Settings, Users } from 'lucide-react';
import { useLogout } from '../api/hooks';
import { initials } from '../lib/format';
import { Menu, MenuItem, MenuSeparator, Popover, useToast } from '../ui';
import { useAuth } from './AuthContext';
import { ChangePasswordDialog } from './ChangePasswordDialog';

export function UserMenu() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const logout = useLogout();
  const toast = useToast();
  const [passwordOpen, setPasswordOpen] = useState(false);

  if (!user) return null;

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        navigate('/login', { replace: true });
      },
      onError: () => toast.push('Não foi possível sair. Tente novamente.', 'error'),
    });
  };

  return (
    <>
      <Popover
        align="end"
        ariaLabel="Menu do usuário"
        trigger={(props) => (
          <button type="button" className="user-menu__trigger" {...props} aria-label="Menu do usuário">
            <span className="avatar" aria-hidden="true">
              {initials(user.displayName)}
            </span>
            <span className="user-menu__name">{user.displayName}</span>
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        )}
      >
        {(close) => (
          <Menu label="Menu do usuário">
            <div className="menu__caption">
              <strong>{user.displayName}</strong>
              <span>{user.username}</span>
            </div>
            <MenuSeparator />
            <MenuItem
              icon={<KeyRound size={16} />}
              onSelect={() => {
                close();
                setPasswordOpen(true);
              }}
            >
              Trocar senha
            </MenuItem>
            {isAdmin ? (
              <MenuItem
                icon={<Users size={16} />}
                onSelect={() => {
                  close();
                  navigate('/admin/usuarios');
                }}
              >
                Gestão de usuários
              </MenuItem>
            ) : null}
            {isAdmin ? (
              <MenuItem
                icon={<Settings size={16} />}
                onSelect={() => {
                  close();
                  navigate('/admin/configuracoes');
                }}
              >
                Configurações do sistema
              </MenuItem>
            ) : null}
            <MenuSeparator />
            <MenuItem icon={<LogOut size={16} />} danger onSelect={handleLogout}>
              Sair
            </MenuItem>
          </Menu>
        )}
      </Popover>
      <ChangePasswordDialog open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </>
  );
}
