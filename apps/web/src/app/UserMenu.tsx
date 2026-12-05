import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ChevronDown, KeyRound, Languages, LogOut, Settings, Users } from 'lucide-react';
import { useLogout } from '../api/hooks';
import { initials } from '../lib/format';
import { Menu, MenuItem, MenuSeparator, Popover, useToast } from '../ui';
import { useAuth } from './AuthContext';
import { ChangePasswordDialog } from './ChangePasswordDialog';
import { t, UI_LOCALE_NAMES } from '@editmytex/shared';
import { otherUiLocale, setUiLocale } from '../i18n/locale';

/** Eventos usados pelos comandos de conta (paleta e atalhos). */
const PASSWORD_EVENT = 'editmytex:account-password';
const LOGOUT_EVENT = 'editmytex:account-logout';
const ADMIN_EVENT = 'editmytex:account-admin';

export function UserMenu() {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();
  const logout = useLogout();
  const toast = useToast();
  const [passwordOpen, setPasswordOpen] = useState(false);

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => {
        navigate('/login', { replace: true });
      },
      onError: () => toast.push(t('Não foi possível sair. Tente novamente.'), 'error'),
    });
  };

  // Os comandos de conta publicam eventos; o menu é quem conhece as ações.
  const actions = useRef({ handleLogout });
  actions.current.handleLogout = handleLogout;

  useEffect(() => {
    const onPassword = () => setPasswordOpen(true);
    const onLogout = () => actions.current.handleLogout();
    const onAdmin = () => navigate('/admin/usuarios');
    window.addEventListener(PASSWORD_EVENT, onPassword);
    window.addEventListener(LOGOUT_EVENT, onLogout);
    window.addEventListener(ADMIN_EVENT, onAdmin);
    return () => {
      window.removeEventListener(PASSWORD_EVENT, onPassword);
      window.removeEventListener(LOGOUT_EVENT, onLogout);
      window.removeEventListener(ADMIN_EVENT, onAdmin);
    };
  }, [navigate]);

  if (!user) return null;

  return (
    <>
      <Popover
        align="end"
        ariaLabel={t('Menu do usuário')}
        trigger={(props) => (
          <button type="button" className="user-menu__trigger" {...props} aria-label={t('Menu do usuário')}>
            <span className="avatar" aria-hidden="true">
              {initials(user.displayName)}
            </span>
            <span className="user-menu__name">{user.displayName}</span>
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        )}
      >
        {(close) => (
          <Menu label={t('Menu do usuário')}>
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
              {t('Trocar senha')}
            </MenuItem>
            {isAdmin ? (
              <MenuItem
                icon={<Users size={16} />}
                onSelect={() => {
                  close();
                  navigate('/admin/usuarios');
                }}
              >
                {t('Gestão de usuários')}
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
                {t('Configurações do sistema')}
              </MenuItem>
            ) : null}
            <MenuItem
              icon={<Languages size={16} />}
              onSelect={() => {
                close();
                setUiLocale(otherUiLocale());
              }}
            >
              {UI_LOCALE_NAMES[otherUiLocale()]}
            </MenuItem>
            <MenuSeparator />
            <MenuItem icon={<LogOut size={16} />} danger onSelect={handleLogout}>
              {t('Sair')}
            </MenuItem>
          </Menu>
        )}
      </Popover>
      <ChangePasswordDialog open={passwordOpen} onClose={() => setPasswordOpen(false)} />
    </>
  );
}
