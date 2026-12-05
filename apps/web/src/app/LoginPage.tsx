import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { LogIn } from 'lucide-react';
import { Button, TextField } from '../ui';
import { errorMessage } from '../api/client';
import { useLogin } from '../api/hooks';
import { useAuth } from './AuthContext';
import { LoadingScreen } from './LoadingScreen';
import { Logo } from './Logo';
import { safeReturnPath } from './returnPath';
import { t, UI_LOCALE_NAMES, UI_LOCALES } from '@editmytex/shared';
import { setUiLocale, uiLocale } from '../i18n/locale';

export function LoginPage() {
  const { user, isLoading } = useAuth();
  const login = useLogin();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnTo = safeReturnPath(searchParams.get('voltar'));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState('');

  if (isLoading) return <LoadingScreen label={t('Carregando…')} />;
  if (user) return <Navigate to={returnTo} replace />;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!username.trim() || !password) {
      setFormError(t('Informe o usuário e a senha.'));
      return;
    }
    login.mutate(
      { username: username.trim(), password },
      {
        onSuccess: () => navigate(returnTo, { replace: true }),
        onError: (error) => setFormError(errorMessage(error)),
      },
    );
  };

  return (
    <main className="login-page">
      <div className="login-card">
        <Logo link={false} size="md" />
        <div className="login-card__heading">
          <h1>{t('Entrar na sua conta')}</h1>
          <p>{t('Continue de onde parou nos seus documentos acadêmicos.')}</p>
        </div>
        <form className="login-form" onSubmit={submit} noValidate>
          <TextField
            label={t('Usuário')}
            name="username"
            autoComplete="username"
            autoFocus
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
          <TextField
            label={t('Senha')}
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={formError || undefined}
          />
          <Button
            type="submit"
            variant="primary"
            block
            loading={login.isPending}
            iconLeft={<LogIn size={18} aria-hidden="true" />}
          >
            {t('Entrar')}
          </Button>
        </form>
        <p className="login-card__hint">
          {t('Não há cadastro público. Solicite um convite ao administrador do editMytex.')}
        </p>
        <div className="login-card__language" role="group" aria-label={t('Idioma da interface')}>
          {UI_LOCALES.map((locale) => (
            <button
              key={locale}
              type="button"
              lang={locale === 'en' ? 'en' : 'pt-BR'}
              aria-pressed={uiLocale() === locale}
              onClick={() => setUiLocale(locale)}
            >
              {UI_LOCALE_NAMES[locale]}
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
