import { useEffect, useState } from 'react';
import type { User, UserRole } from '@editmytex/shared';
import { Pencil, Plus, Trash2, Users } from 'lucide-react';
import { errorMessage } from '../api/client';
import { useCreateUser, useDeleteUser, useUpdateUser, useUsers } from '../api/hooks';
import { formatDate } from '../lib/format';
import { Button, ConfirmDialog, Dialog, IconButton, Select, TextField, useToast } from '../ui';
import { AppHeader } from './AppHeader';
import { AdminNav } from './AdminSettingsPage';
import { useAuth } from './AuthContext';

const ROLE_OPTIONS = [
  { value: 'user', label: 'Usuário' },
  { value: 'admin', label: 'Administrador' },
];

function roleLabel(role: UserRole): string {
  return role === 'admin' ? 'Administrador' : 'Usuário';
}

interface UserFormState {
  username: string;
  displayName: string;
  password: string;
  role: UserRole;
}

const EMPTY_FORM: UserFormState = { username: '', displayName: '', password: '', role: 'user' };

export function AdminUsersPage() {
  const { data: users, isLoading, isError, error, refetch } = useUsers();
  const { user: currentUser } = useAuth();
  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();
  const toast = useToast();

  const [dialogMode, setDialogMode] = useState<'create' | 'edit' | null>(null);
  const [editing, setEditing] = useState<User | null>(null);
  const [form, setForm] = useState<UserFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);

  useEffect(() => {
    if (dialogMode === null) return;
    if (dialogMode === 'edit' && editing) {
      setForm({
        username: editing.username,
        displayName: editing.displayName,
        password: '',
        role: editing.role,
      });
    } else {
      setForm(EMPTY_FORM);
    }
    setFormError('');
  }, [dialogMode, editing]);

  const openCreate = () => {
    setEditing(null);
    setDialogMode('create');
  };

  const openEdit = (user: User) => {
    setEditing(user);
    setDialogMode('edit');
  };

  const closeDialog = () => {
    setDialogMode(null);
    setEditing(null);
  };

  const submit = () => {
    setFormError('');
    if (!form.displayName.trim()) {
      setFormError('Informe o nome de exibição.');
      return;
    }
    if (dialogMode === 'create') {
      if (!form.username.trim()) {
        setFormError('Informe o nome de usuário.');
        return;
      }
      if (form.password.length < 6) {
        setFormError('A senha deve ter pelo menos 6 caracteres.');
        return;
      }
      createUser.mutate(
        {
          username: form.username.trim(),
          displayName: form.displayName.trim(),
          password: form.password,
          role: form.role,
        },
        {
          onSuccess: () => {
            toast.push('Usuário criado.');
            closeDialog();
          },
          onError: (mutationError) => setFormError(errorMessage(mutationError)),
        },
      );
      return;
    }
    if (!editing) return;
    if (form.password && form.password.length < 6) {
      setFormError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    updateUser.mutate(
      {
        id: editing.id,
        body: {
          displayName: form.displayName.trim(),
          role: form.role,
          ...(form.password ? { password: form.password } : {}),
        },
      },
      {
        onSuccess: () => {
          toast.push('Usuário atualizado.');
          closeDialog();
        },
        onError: (mutationError) => setFormError(errorMessage(mutationError)),
      },
    );
  };

  const handleDelete = () => {
    if (!deleteTarget) return;
    deleteUser.mutate(deleteTarget.id, {
      onSuccess: () => {
        toast.push('Usuário removido.');
        setDeleteTarget(null);
      },
      onError: (mutationError) => {
        toast.push(errorMessage(mutationError), 'error');
        setDeleteTarget(null);
      },
    });
  };

  const saving = createUser.isPending || updateUser.isPending;

  return (
    <div className="page-shell">
      <AppHeader />
      <main className="page-content">
        <AdminNav active="usuarios" />
        <div className="page-heading">
          <div>
            <h1>Gestão de usuários</h1>
            <p>Crie contas e defina quem pode administrar o editMytex.</p>
          </div>
          <Button variant="primary" iconLeft={<Plus size={18} />} onClick={openCreate}>
            Adicionar usuário
          </Button>
        </div>

        {isLoading ? (
          <p className="empty-note">Carregando usuários…</p>
        ) : isError ? (
          <div className="empty-state">
            <p>{errorMessage(error, 'Não foi possível carregar os usuários.')}</p>
            <Button variant="outline" onClick={() => void refetch()}>
              Tentar novamente
            </Button>
          </div>
        ) : !users || users.length === 0 ? (
          <div className="empty-state">
            <Users size={28} aria-hidden="true" />
            <p>Nenhum usuário cadastrado.</p>
          </div>
        ) : (
          <div className="users-card">
            <table className="users-table">
              <thead>
                <tr>
                  <th scope="col">Nome</th>
                  <th scope="col">Usuário</th>
                  <th scope="col">Papel</th>
                  <th scope="col">Criado em</th>
                  <th scope="col">
                    <span className="visually-hidden">Ações</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => {
                  const self = user.id === currentUser?.id;
                  return (
                    <tr key={user.id}>
                      <td>
                        <span className="users-table__name">
                          {user.displayName}
                          {self ? <span className="users-table__self"> (você)</span> : null}
                        </span>
                      </td>
                      <td>
                        <code>{user.username}</code>
                      </td>
                      <td>
                        <span className={['role-badge', `role-badge--${user.role}`].join(' ')}>
                          {roleLabel(user.role)}
                        </span>
                      </td>
                      <td>{formatDate(user.createdAt)}</td>
                      <td>
                        <div className="users-table__actions">
                          <IconButton
                            label={`Editar ${user.displayName}`}
                            size="sm"
                            onClick={() => openEdit(user)}
                          >
                            <Pencil size={16} />
                          </IconButton>
                          <IconButton
                            label={`Remover ${user.displayName}`}
                            size="sm"
                            disabled={self}
                            title={
                              self
                                ? 'Você não pode remover a própria conta.'
                                : `Remover ${user.displayName}`
                            }
                            onClick={() => setDeleteTarget(user)}
                          >
                            <Trash2 size={16} />
                          </IconButton>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>

      <Dialog
        open={dialogMode !== null}
        onClose={closeDialog}
        title={dialogMode === 'create' ? 'Adicionar usuário' : 'Editar usuário'}
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={closeDialog} disabled={saving}>
              Cancelar
            </Button>
            <Button variant="primary" onClick={submit} loading={saving}>
              {dialogMode === 'create' ? 'Criar usuário' : 'Salvar alterações'}
            </Button>
          </>
        }
      >
        <div className="form-stack">
          {dialogMode === 'create' ? (
            <TextField
              label="Nome de usuário"
              autoFocus
              autoComplete="off"
              value={form.username}
              onChange={(event) => setForm({ ...form, username: event.target.value })}
              hint="Sem espaços. Será usado para entrar."
            />
          ) : null}
          <TextField
            label="Nome de exibição"
            autoFocus={dialogMode === 'edit'}
            value={form.displayName}
            onChange={(event) => setForm({ ...form, displayName: event.target.value })}
          />
          <TextField
            label={dialogMode === 'create' ? 'Senha' : 'Nova senha (opcional)'}
            type="password"
            autoComplete="new-password"
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
            hint={
              dialogMode === 'create'
                ? 'Pelo menos 6 caracteres.'
                : 'Deixe em branco para manter a senha atual.'
            }
          />
          <Select
            label="Papel"
            value={form.role}
            onChange={(event) => setForm({ ...form, role: event.target.value as UserRole })}
            options={ROLE_OPTIONS}
            hint="Administradores podem gerenciar usuários."
          />
          {formError ? (
            <p className="field__error" role="alert">
              {formError}
            </p>
          ) : null}
        </div>
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Remover usuário"
        message={`A conta de “${deleteTarget?.displayName ?? ''}” será removida. Os projetos dessa pessoa também deixarão de ficar acessíveis.`}
        confirmLabel="Remover usuário"
        danger
        loading={deleteUser.isPending}
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}
