import { useEffect, useState } from 'react';
import { Button, Dialog, TextField, useToast } from '../ui';
import { errorMessage } from '../api/client';
import { useChangePassword } from '../api/hooks';
import { t } from '@editmytex/shared';

export interface ChangePasswordDialogProps {
  open: boolean;
  onClose: () => void;
}

export function ChangePasswordDialog({ open, onClose }: ChangePasswordDialogProps) {
  const mutation = useChangePassword();
  const toast = useToast();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (open) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmation('');
      setFormError('');
      mutation.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = () => {
    setFormError('');
    if (!currentPassword || !newPassword) {
      setFormError(t('Preencha a senha atual e a nova senha.'));
      return;
    }
    if (newPassword.length < 6) {
      setFormError(t('A nova senha deve ter pelo menos 6 caracteres.'));
      return;
    }
    if (newPassword !== confirmation) {
      setFormError(t('A confirmação não confere com a nova senha.'));
      return;
    }
    mutation.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => {
          toast.push(t('Senha alterada.'));
          onClose();
        },
        onError: (error) => setFormError(errorMessage(error)),
      },
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('Trocar senha')}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={mutation.isPending}>
            {t('Cancelar')}
          </Button>
          <Button variant="primary" onClick={submit} loading={mutation.isPending}>
            {t('Salvar senha')}
          </Button>
        </>
      }
    >
      <div className="form-stack">
        <TextField
          label={t('Senha atual')}
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
        />
        <TextField
          label={t('Nova senha')}
          type="password"
          autoComplete="new-password"
          hint={t('Pelo menos 6 caracteres.')}
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
        />
        <TextField
          label={t('Repetir senha')}
          type="password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          error={formError || undefined}
        />
      </div>
    </Dialog>
  );
}
