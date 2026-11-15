import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { LogIn } from 'lucide-react';
import { Button, TextField } from '../ui';
import { errorMessage } from '../api/client';
import { useLogin } from '../api/hooks';
import { useAuth } from './AuthContext';
import { LoadingScreen } from './LoadingScreen';
import { Logo } from './Logo';

export function LoginPage() {
  const { user, isLoading } = useAuth();
  const login = useLogin();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState('');

  if (isLoading) return <LoadingScreen label="Carregando…" />;
  if (user) return <Navigate to="/" replace />;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setFormError('');
    if (!username.trim() || !password) {
      setFormError('Informe o usuário e a senha.');
      return;
    }
    login.mutate(
      { username: username.trim(), password },
      {
        onSuccess: () => navigate('/', { replace: true }),
        onError: (error) => setFormError(errorMessage(error)),
      },
    );
  };

  return (
    <main className="login-page">
      <div className="login-card">
        <Logo link={false} />
        <div className="login-card__heading">
          <h1>Entrar na sua conta</h1>
          <p>Continue de onde parou nos seus documentos acadêmicos.</p>
        </div>
        <form className="login-form" onSubmit={submit} noValidate>
          <TextField
            label="Usuário"
            name="username"
            autoComplete="username"
            autoFocus
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
          <TextField
            label="Senha"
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
            Entrar
          </Button>
        </form>
        <p className="login-card__hint">
          Não há cadastro público. Solicite um convite ao administrador do Acadoc.
        </p>
      </div>
    </main>
  );
}
