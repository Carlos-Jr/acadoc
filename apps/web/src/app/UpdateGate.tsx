import { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '../ui';
import {
  hasActiveEditors,
  pendingWorkState,
  reportServerVersion,
  useAppVersion,
} from './appVersion';
import { LoadingScreen } from './LoadingScreen';
import { t } from '@editmytex/shared';

/** Contagem antes de recarregar quando há um editor aberto. */
export const EDITOR_COUNTDOWN_S = 10;
/** Intervalo da conferência de versão para abas paradas. */
export const VERSION_POLL_MS = 5 * 60 * 1000;
const CHECK_SAVED_MS = 400;
/** Uma tentativa por versão: evita recarregar sem parar se algo der errado. */
const TRIED_KEY = 'editmytex:update-tried';

function alreadyTried(version: string): boolean {
  try {
    return window.sessionStorage.getItem(TRIED_KEY) === version;
  } catch {
    return false;
  }
}

function markTried(version: string): void {
  try {
    window.sessionStorage.setItem(TRIED_KEY, version);
  } catch {
    // Sem sessionStorage: segue sem a proteção contra repetição.
  }
}

async function fetchServerVersion(): Promise<void> {
  try {
    const response = await fetch('/version.json', { cache: 'no-store' });
    if (!response.ok) return;
    const data = (await response.json()) as { version?: unknown };
    if (typeof data.version === 'string') reportServerVersion(data.version);
  } catch {
    // Sem rede agora: a próxima resposta da API ou conferência resolve.
  }
}

type Phase = 'idle' | 'countdown' | 'waiting' | 'blocked' | 'reloading';

/**
 * Mantém o app na versão do servidor. Quando uma versão nova é publicada:
 * - sem editor aberto, recarrega na hora;
 * - com editor aberto, avisa com uma contagem, espera o texto ser salvo e
 *   recarrega;
 * - se há texto que não pode ser salvo sozinho (conflito, bloqueio, erro),
 *   só avisa e a pessoa decide quando atualizar.
 */
export function UpdateGate({ reload = () => window.location.reload() }: { reload?: () => void }) {
  const newVersion = useAppVersion((state) => state.newVersion);
  const [phase, setPhase] = useState<Phase>('idle');
  const [seconds, setSeconds] = useState(EDITOR_COUNTDOWN_S);
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  // Abas paradas também precisam descobrir a versão nova.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void fetchServerVersion();
    };
    const timer = window.setInterval(() => void fetchServerVersion(), VERSION_POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    if (!newVersion) return;
    if (alreadyTried(newVersion)) {
      setPhase('blocked');
      return;
    }
    if (!hasActiveEditors() && pendingWorkState() === 'clean') {
      markTried(newVersion);
      setPhase('reloading');
      reloadRef.current();
      return;
    }
    setSeconds(EDITOR_COUNTDOWN_S);
    setPhase('countdown');
  }, [newVersion]);

  useEffect(() => {
    if (phase !== 'countdown') return;
    if (seconds <= 0) {
      setPhase('waiting');
      return;
    }
    const timer = window.setTimeout(() => setSeconds((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [phase, seconds]);

  useEffect(() => {
    if (phase !== 'waiting' || !newVersion) return;
    const check = () => {
      const state = pendingWorkState();
      if (state === 'clean') {
        markTried(newVersion);
        setPhase('reloading');
        reloadRef.current();
      } else if (state === 'blocked') {
        setPhase('blocked');
      }
    };
    check();
    const timer = window.setInterval(check, CHECK_SAVED_MS);
    return () => window.clearInterval(timer);
  }, [phase, newVersion]);

  const updateNow = () => {
    if (newVersion) markTried(newVersion);
    setPhase('reloading');
    reloadRef.current();
  };

  if (phase === 'idle') return null;
  if (phase === 'reloading') {
    return (
      <div className="update-overlay">
        <LoadingScreen label={t('Atualizando o editMytex…')} />
      </div>
    );
  }

  const message =
    phase === 'countdown'
      ? t('Nova versão do editMytex. Atualizando em {seconds} s…', { seconds })
      : phase === 'waiting'
        ? t('Nova versão do editMytex. Salvando antes de atualizar…')
        : t('Há uma nova versão do editMytex.');

  return (
    <div className="update-banner" role="status" aria-live="polite">
      <RefreshCw size={16} aria-hidden="true" />
      <span>{message}</span>
      <Button size="sm" variant={phase === 'blocked' ? 'primary' : 'outline'} onClick={updateNow}>
        {t('Atualizar agora')}
      </Button>
    </div>
  );
}
