/**
 * Aviso de conflito de versão no capítulo aberto.
 *
 * A versão local recusada pelo servidor continua visível e copiável; o painel
 * de comparação mostra, lado a lado, o texto local e o texto do servidor para
 * que nada seja perdido em silêncio.
 */
import { useMemo, useState } from 'react';
import { Check, ClipboardCopy, GitCompare, History, RotateCcw, X } from 'lucide-react';
import type { ChapterContent } from '@editmytex/shared';
import { Button } from '../../ui';
import { chapterPlainText, type StoredConflict } from '../conflict';
import { t } from '@editmytex/shared';

export interface ConflictNoticeProps {
  conflict: StoredConflict;
  /** `null` quando a versão do servidor não pôde ser carregada agora. */
  serverContent: ChapterContent | null;
  onUseLocal: () => void;
  onDiscard: () => void;
}

export function ConflictNotice({
  conflict,
  serverContent,
  onUseLocal,
  onDiscard,
}: ConflictNoticeProps) {
  const [copied, setCopied] = useState(false);
  const [comparing, setComparing] = useState(false);

  const localText = useMemo(() => chapterPlainText(conflict.content), [conflict.content]);
  const serverText = useMemo(
    () => (serverContent ? chapterPlainText(serverContent) : ''),
    [serverContent],
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(localText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Área de transferência bloqueada: o painel de comparação ainda mostra
      // o texto para seleção manual.
      setComparing(true);
    }
  };

  return (
    <section className="conflict-notice" role="alert" aria-label={t('Conflito de versão')}>
      <div className="conflict-notice__head">
        <span className="conflict-notice__icon" aria-hidden="true">
          <History size={16} />
        </span>
        <div className="conflict-notice__text">
          <p className="conflict-notice__title">{t('Este capítulo foi alterado em outro lugar')}</p>
          <p className="conflict-notice__message">
            {serverContent
              ? t('Carregamos a versão mais recente do servidor. Sua versão local não foi salva e está guardada abaixo — copie ou reaplique antes de fechar.')
              : t('Não foi possível carregar a versão do servidor agora. Sua versão local está guardada abaixo e continua no editor — copie antes de fechar.')}
          </p>
        </div>
        <button
          type="button"
          className="conflict-notice__close"
          aria-label={t('Fechar aviso de conflito')}
          onClick={onDiscard}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="conflict-notice__actions">
        <Button
          variant="secondary"
          size="sm"
          iconLeft={
            copied ? <Check size={14} aria-hidden="true" /> : <ClipboardCopy size={14} aria-hidden="true" />
          }
          onClick={() => void copy()}
        >
          {copied ? t('Copiado') : t('Copiar minha versão')}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          iconLeft={<GitCompare size={14} aria-hidden="true" />}
          aria-expanded={comparing}
          onClick={() => setComparing((value) => !value)}
        >
          {t('Comparar versões')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          iconLeft={<RotateCcw size={14} aria-hidden="true" />}
          onClick={onUseLocal}
        >
          {t('Usar minha versão')}
        </Button>
      </div>

      {comparing ? (
        <div className="conflict-compare" aria-label={t('Comparação de versões')}>
          <div className="conflict-compare__side">
            <h3 className="conflict-compare__title">{t('Minha versão (não salva)')}</h3>
            <pre className="conflict-compare__text">{localText || t('(sem texto)')}</pre>
          </div>
          <div className="conflict-compare__side">
            <h3 className="conflict-compare__title">{t('Versão do servidor')}</h3>
            <pre className="conflict-compare__text">
              {serverContent ? serverText || t('(sem texto)') : t('(versão do servidor não disponível)')}
            </pre>
          </div>
        </div>
      ) : null}
    </section>
  );
}
