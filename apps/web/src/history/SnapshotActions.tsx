/**
 * Ações do ponto em visualização (nomear, restaurar o projeto e criar um novo
 * projeto a partir dele), no painel Histórico da barra lateral.
 *
 * Restaurar um único capítulo fica na área central, junto do capítulo aberto:
 * só ali se sabe qual capítulo está sendo comparado.
 */
import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Bookmark, Copy, RotateCcw } from 'lucide-react';
import { errorMessage } from '../api/client';
import { useProject } from '../api/hooks';
import { queryKeys } from '../api/keys';
import { Button, ConfirmDialog, Dialog, TextField, useToast } from '../ui';
import { commitsApi, historyKeys } from './api';
import { useHistory } from './context';
import { formatSnapshotStamp } from './summary';
import { t } from '@editmytex/shared';

export function SnapshotActions() {
  const {
    projectId,
    selectedCommitId,
    commits,
    canEdit,
    afterRestore,
  } = useHistory();
  const client = useQueryClient();
  const navigate = useNavigate();
  const { push } = useToast();
  const projectQuery = useProject(projectId);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [forkOpen, setForkOpen] = useState(false);
  const [forkTitle, setForkTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const closeConfirm = useCallback(() => setConfirmOpen(false), []);
  const closeRename = useCallback(() => setRenameOpen(false), []);
  const closeFork = useCallback(() => setForkOpen(false), []);

  if (!selectedCommitId) return null;

  const commit = commits.find((item) => item.id === selectedCommitId) ?? null;
  const stamp = commit ? formatSnapshotStamp(commit.createdAt) : '';
  const projectTitle = projectQuery.data?.title ?? t('Projeto');

  const openRename = () => {
    setRenameValue(commit?.label ?? '');
    setRenameOpen(true);
  };

  const openFork = () => {
    setForkTitle(stamp ? `${projectTitle} (${stamp})` : projectTitle);
    setForkOpen(true);
  };

  const handleRestore = async () => {
    setBusy(true);
    try {
      const result = await commitsApi.restore(projectId, selectedCommitId);
      // O ponto de segurança guarda o estado atual; nomeá-lo deixa o desfazer explícito.
      if (result.commit && result.commit.trigger === 'restore' && !result.commit.label) {
        try {
          await commitsApi.rename(projectId, result.commit.id, t('Antes da restauração'));
        } catch {
          // Sem nome o ponto continua existindo; o aviso abaixo segue verdadeiro.
        }
      }
      setConfirmOpen(false);
      await afterRestore();
      push(t('Restaurado. Para desfazer, restaure o ponto \'Antes da restauração\'.'), 'success');
    } catch (error) {
      push(errorMessage(error, t('Não foi possível restaurar este ponto.')), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRename = async (label: string | null) => {
    setBusy(true);
    try {
      await commitsApi.rename(projectId, selectedCommitId, label);
      await client.invalidateQueries({ queryKey: historyKeys.all(projectId) });
      push(label ? t('Ponto nomeado.') : t('Nome do ponto removido.'), 'success');
      setRenameOpen(false);
    } catch (error) {
      push(errorMessage(error, t('Não foi possível nomear o ponto.')), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFork = async () => {
    setBusy(true);
    try {
      const result = await commitsApi.fork(
        projectId,
        selectedCommitId,
        forkTitle.trim() || `${projectTitle} (${stamp})`,
      );
      await client.invalidateQueries({ queryKey: queryKeys.projects });
      setForkOpen(false);
      navigate(`/projeto/${result.project.id}`);
    } catch (error) {
      push(errorMessage(error, t('Não foi possível criar o projeto.')), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="history-actions" aria-label={t('Ações do ponto selecionado')}>
      {canEdit ? (
        <Button
          variant="outline"
          size="sm"
          block
          iconLeft={<RotateCcw size={15} />}
          disabled={busy}
          onClick={() => setConfirmOpen(true)}
        >
          {t('Restaurar projeto inteiro')}
        </Button>
      ) : null}
      {canEdit ? (
        <Button
          variant="ghost"
          size="sm"
          block
          iconLeft={<Bookmark size={15} />}
          disabled={busy}
          onClick={openRename}
        >
          {t('Nomear ponto')}
        </Button>
      ) : null}
      <Button
        variant="ghost"
        size="sm"
        block
        iconLeft={<Copy size={15} />}
        disabled={busy}
        onClick={openFork}
      >
        {t('Criar projeto a partir daqui')}
      </Button>

      <ConfirmDialog
        open={confirmOpen}
        title={t('Restaurar o projeto inteiro?')}
        message={t('Todos os capítulos, as configurações e a bibliografia voltam para {stamp}. O estado atual vira o ponto "Antes da restauração" e pode ser recuperado depois.', { stamp })}
        confirmLabel={t('Restaurar projeto')}
        loading={busy}
        onConfirm={() => void handleRestore()}
        onClose={closeConfirm}
      />

      <Dialog
        open={renameOpen}
        onClose={closeRename}
        title={t('Nomear ponto')}
        info={t('Pontos nomeados nunca são removidos automaticamente.')}
        size="sm"
        footer={
          <>
            {commit?.label ? (
              <Button
                variant="ghost"
                onClick={() => void handleRename(null)}
                disabled={busy}
                className="history-dialog__spacer"
              >
                {t('Remover nome')}
              </Button>
            ) : null}
            <Button variant="ghost" onClick={closeRename}>
              {t('Cancelar')}
            </Button>
            <Button
              variant="primary"
              onClick={() => void handleRename(renameValue.trim() || null)}
              loading={busy}
            >
              {t('Salvar nome')}
            </Button>
          </>
        }
      >
        <TextField
          label={t('Nome do ponto')}
          placeholder={t('Versão enviada ao orientador')}
          value={renameValue}
          onChange={(event) => setRenameValue(event.target.value)}
          maxLength={80}
          autoFocus
        />
      </Dialog>

      <Dialog
        open={forkOpen}
        onClose={closeFork}
        title={t('Criar projeto a partir daqui')}
        info={t('O projeto atual não muda.')}
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={closeFork}>
              {t('Cancelar')}
            </Button>
            <Button variant="primary" onClick={() => void handleFork()} loading={busy}>
              {t('Criar projeto')}
            </Button>
          </>
        }
      >
        <TextField
          label={t('Título do novo projeto')}
          value={forkTitle}
          onChange={(event) => setForkTitle(event.target.value)}
          maxLength={120}
          autoFocus
        />
      </Dialog>
    </div>
  );
}
