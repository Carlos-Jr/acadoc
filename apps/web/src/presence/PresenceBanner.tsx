/**
 * Avisos discretos de presença e bloqueio, no topo do texto do capítulo.
 *
 * - `PresenceHolderBar`: outra pessoa está editando; o texto fica em leitura.
 *   Quando o bloqueio é de outra aba/dispositivo do PRÓPRIO usuário, o aviso é
 *   outro e oferece "Editar aqui".
 * - `PresenceGrantedNote`: o bloqueio chegou e a edição foi liberada.
 * - `PresenceLockedBar`: o servidor recusou um salvamento (423); as alterações
 *   locais continuam guardadas e podem ser copiadas.
 */
import { Check, ClipboardCopy, Lock, MonitorSmartphone, X } from 'lucide-react';
import { Button } from '../ui';
import { presenceInitials } from './avatar';
import { usePresenceStore } from './store';
import { t } from '@editmytex/shared';

export interface PresenceHolderBarProps {
  name: string;
  color: string;
}

export function PresenceHolderBar({ name, color }: PresenceHolderBarProps) {
  // O bloqueio da própria pessoa em outra aba/dispositivo chega pela store (a
  // faixa só recebe nome e cor do capítulo aberto).
  const selfLock = usePresenceStore((state) => state.selfLock);
  const takeOver = usePresenceStore((state) => state.takeOver);

  if (selfLock) {
    return (
      <div className="presence-bar presence-bar--holder presence-bar--self" role="status">
        <span className="presence-bar__icon" aria-hidden="true">
          <MonitorSmartphone size={15} />
        </span>
        <p className="presence-bar__text">
          <strong>{t('Este capítulo está aberto em outra aba ou dispositivo seu.')}</strong> {t('Você pode ler; para escrever aqui, use “Editar aqui”.')}
        </p>
        <Button variant="secondary" size="sm" onClick={() => takeOver?.()}>
          {t('Editar aqui')}
        </Button>
      </div>
    );
  }

  return (
    <div className="presence-bar presence-bar--holder" role="status">
      <span className="presence-avatar presence-avatar--sm" style={{ background: color }} aria-hidden="true">
        {presenceInitials(name)}
      </span>
      <p className="presence-bar__text">
        <strong>{name}</strong> {t('está editando este capítulo. Você pode ler; a edição libera quando essa pessoa sair.')}
      </p>
    </div>
  );
}

export interface PresenceGrantedNoteProps {
  text: string;
}

export function PresenceGrantedNote({ text }: PresenceGrantedNoteProps) {
  return (
    <div className="presence-bar presence-bar--granted" role="status">
      <Check size={15} aria-hidden="true" />
      <p className="presence-bar__text">{text}</p>
    </div>
  );
}

export interface PresenceLockedBarProps {
  message: string;
  onCopy: () => void;
  onDismiss: () => void;
  copied?: boolean;
}

export function PresenceLockedBar({
  message,
  onCopy,
  onDismiss,
  copied = false,
}: PresenceLockedBarProps) {
  return (
    <div className="presence-bar presence-bar--locked" role="alert" aria-label={t('Edição bloqueada')}>
      <span className="presence-bar__icon" aria-hidden="true">
        <Lock size={15} />
      </span>
      <div className="presence-bar__text">
        <p>
          <strong>{message}</strong> {t('Suas alterações não foram salvas e continuam guardadas neste navegador.')}
        </p>
      </div>
      <Button
        variant="secondary"
        size="sm"
        iconLeft={
          copied ? <Check size={14} aria-hidden="true" /> : <ClipboardCopy size={14} aria-hidden="true" />
        }
        onClick={onCopy}
      >
        {copied ? t('Copiado') : t('Copiar minhas alterações')}
      </Button>
      <button
        type="button"
        className="presence-bar__close"
        aria-label={t('Dispensar aviso de bloqueio')}
        onClick={onDismiss}
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
