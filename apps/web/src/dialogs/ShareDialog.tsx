import { useEffect, useState } from 'react';
import { UserPlus, X } from 'lucide-react';
import type { ProjectMember } from '@acadoc/shared';
import { errorMessage } from '../api/client';
import {
  useAddMember,
  useMembers,
  useRemoveMember,
  useUpdateMemberRole,
  type ShareRole,
} from '../api/members';
import { Button, Dialog, IconButton, Select, TextField, useToast } from '../ui';

export interface ShareDialogProps {
  open: boolean;
  projectId: string;
  /** Somente o dono gerencia membros. */
  canManage: boolean;
  onClose: () => void;
}

const ROLE_OPTIONS: Array<{ value: ShareRole; label: string }> = [
  { value: 'reviewer', label: 'Revisor (lê e comenta)' },
  { value: 'editor', label: 'Editor (edita o conteúdo)' },
];

function roleLabel(role: ProjectMember['role']): string {
  if (role === 'owner') return 'Dono';
  return role === 'editor' ? 'Editor' : 'Revisor';
}

/** Compartilhamento do projeto: membros, papéis e remoção. */
export function ShareDialog({ open, projectId, canManage, onClose }: ShareDialogProps) {
  const membersQuery = useMembers(projectId, open);
  const addMember = useAddMember(projectId);
  const updateRole = useUpdateMemberRole(projectId);
  const removeMember = useRemoveMember(projectId);
  const toast = useToast();

  const [username, setUsername] = useState('');
  const [role, setRole] = useState<ShareRole>('reviewer');
  const [error, setError] = useState('');
  const [removeTarget, setRemoveTarget] = useState<ProjectMember | null>(null);

  useEffect(() => {
    if (!open) return;
    setUsername('');
    setRole('reviewer');
    setError('');
    setRemoveTarget(null);
  }, [open]);

  const members = membersQuery.data ?? [];

  const submit = () => {
    const value = username.trim();
    if (!value) {
      setError('Informe o nome de usuário.');
      return;
    }
    setError('');
    addMember.mutate(
      { username: value, role },
      {
        onSuccess: (member) => {
          toast.push(`${member.displayName} agora pode acessar o projeto.`);
          setUsername('');
        },
        onError: (submitError) => setError(errorMessage(submitError)),
      },
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Compartilhar projeto"
      description="Convide seu orientador para revisar e comentar o texto."
      size="md"
      footer={
        <Button variant="primary" onClick={onClose}>
          Concluir
        </Button>
      }
    >
      <div className="share-dialog">
        {canManage ? (
          <div className="share-add">
            <TextField
              label="Nome de usuário"
              placeholder="Ex.: orientador"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              error={error || undefined}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
              event.preventDefault();
              submit();
            }
              }}
            />
            <Select
              label="Papel"
              value={role}
              options={ROLE_OPTIONS}
              onChange={(event) => setRole(event.target.value as ShareRole)}
            />
            <Button
              variant="primary"
              iconLeft={<UserPlus size={16} />}
              onClick={submit}
              loading={addMember.isPending}
              className="share-add__button"
            >
              Adicionar
            </Button>
          </div>
        ) : (
          <p className="panel-empty">Apenas o dono do projeto pode gerenciar membros.</p>
        )}

        {membersQuery.isLoading ? (
          <p className="panel-empty">Carregando membros…</p>
        ) : members.length === 0 ? (
          <p className="panel-empty">Nenhum membro ainda.</p>
        ) : (
          <ul className="share-list" aria-label="Membros do projeto">
            {members.map((member) => {
              const isOwner = member.role === 'owner';
              return (
                <li key={member.userId} className="share-item">
                  <div className="share-item__who">
                    <span className="share-item__name">{member.displayName}</span>
                    <span className="share-item__username">@{member.username}</span>
                  </div>
                  {isOwner || !canManage ? (
                    <span className="share-item__role">{roleLabel(member.role)}</span>
                  ) : (
                    <>
                      <Select
                        label={`Papel de ${member.displayName}`}
                        className="share-item__select"
                        value={member.role === 'editor' ? 'editor' : 'reviewer'}
                        options={ROLE_OPTIONS}
                        onChange={(event) => {
                          const next = event.target.value as ShareRole;
                          updateRole.mutate(
                            { userId: member.userId, role: next },
                            {
                              onSuccess: () => toast.push('Papel atualizado.'),
                              onError: (updateError) =>
                                toast.push(errorMessage(updateError), 'error'),
                            },
                          );
                        }}
                      />
                      <IconButton
                        label={`Remover ${member.displayName}`}
                        size="sm"
                        onClick={() => setRemoveTarget(member)}
                      >
                        <X size={16} />
                      </IconButton>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {removeTarget ? (
          <div className="share-confirm">
            <p>
              Remover <strong>{removeTarget.displayName}</strong> do projeto? A pessoa deixa de
              acessar o texto imediatamente.
            </p>
            <div className="share-confirm__actions">
              <Button variant="ghost" size="sm" onClick={() => setRemoveTarget(null)}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={removeMember.isPending}
                onClick={() => {
                  removeMember.mutate(removeTarget.userId, {
                    onSuccess: () => {
                      toast.push('Membro removido.');
                      setRemoveTarget(null);
                    },
                    onError: (removeError) => toast.push(errorMessage(removeError), 'error'),
                  });
                }}
              >
                Remover
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}
