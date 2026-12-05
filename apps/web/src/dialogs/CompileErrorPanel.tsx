/**
 * Detalhes de uma geração de PDF que falhou.
 *
 * Mostra onde o erro está (capítulo, seção e o trecho do texto, com o
 * caractere destacado), leva até ele no editor, abre o erro do LaTeX e o
 * registro completo da compilação, e entrega tudo ao Assistente.
 */
import { useState } from 'react';
import type { CompileErrorLocation, CompileJob } from '@editmytex/shared';
import { Check, Copy, MapPin, ScrollText, Sparkles, Terminal } from 'lucide-react';

import { compileApi, errorMessage } from '../api/client';
import { prepareChatDraft } from '../assistant/chat/store';
import { useAssistantStatus } from '../assistant/status';
import { useUiStore } from '../sidebar/uiStore';
import { Button } from '../ui';

export interface CompileErrorPanelProps {
  projectId: string;
  job: CompileJob;
  /** Revisores não usam o Assistente nem editam o texto. */
  canWrite: boolean;
  /** Fecha o diálogo antes de levar o usuário ao texto ou ao Assistente. */
  onClose: () => void;
}

/** Onde, em palavras: "Capítulo "X" › seção "Y"". */
export function locationLabel(location: CompileErrorLocation): string {
  if (location.area === 'front') return 'Informações do documento (capa, resumo ou pré-textuais)';
  if (location.area === 'references') return 'Referências bibliográficas';
  const chapter = location.chapter ? `Capítulo "${location.chapter}"` : 'Capítulo não identificado';
  return location.section ? `${chapter} › seção "${location.section}"` : chapter;
}

/** Leva ao capítulo e procura o trecho no editor. */
export function showLocationInText(location: CompileErrorLocation): boolean {
  if (!location.chapterId || typeof window === 'undefined') return false;
  window.dispatchEvent(
    new CustomEvent('editmytex:navigate', {
      detail: { chapterId: location.chapterId, target: null, find: location.search },
    }),
  );
  return true;
}

/** Texto do erro para colar em outro lugar (mensagem, local, trecho e erro do LaTeX). */
export function compileErrorReport(job: CompileJob): string {
  const details = job.details;
  const lines = [job.message ?? 'Não foi possível gerar o PDF.'];
  if (details?.location) {
    lines.push('', `Local: ${locationLabel(details.location)}`);
    if (details.location.excerpt) lines.push(`Trecho: ${details.location.excerpt}`);
  }
  if (details?.character) {
    const { char, codePoint, name, invisible } = details.character;
    lines.push(`Caractere: ${invisible ? '(invisível)' : char} ${codePoint}${name ? ` (${name})` : ''}`);
  }
  if (details?.latexError) lines.push('', 'Erro do LaTeX:', details.latexError);
  return lines.join('\n');
}

/** Trecho com o caractere (ou o marcador `[U+XXXX]`) destacado. */
function Excerpt({ text, highlight }: { text: string; highlight: string | null }) {
  if (!highlight) return <>{text}</>;
  const parts = text.split(highlight);
  if (parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((part, index) => (
        <span key={index}>
          {part}
          {index < parts.length - 1 ? (
            <mark className="compile-error__char">{highlight}</mark>
          ) : null}
        </span>
      ))}
    </>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function CompileErrorPanel({ projectId, job, canWrite, onClose }: CompileErrorPanelProps) {
  const { enabled: assistantEnabled } = useAssistantStatus();
  const [showLatex, setShowLatex] = useState(false);
  const [log, setLog] = useState<{ state: 'idle' | 'loading' | 'ready' | 'error'; text: string }>({
    state: 'idle',
    text: '',
  });
  const [copied, setCopied] = useState<'report' | 'log' | null>(null);

  const details = job.details ?? null;
  const location = details?.location ?? null;
  const character = details?.character ?? null;
  const highlight = character
    ? character.invisible
      ? `[${character.codePoint}]`
      : character.char
    : null;
  const others = (details?.occurrences ?? []).filter(
    (item) => !location || item.excerpt !== location.excerpt || item.chapterId !== location.chapterId,
  );

  const toggleLog = async () => {
    if (log.state === 'ready' || log.state === 'error') {
      setLog({ state: 'idle', text: '' });
      return;
    }
    setLog({ state: 'loading', text: '' });
    try {
      setLog({ state: 'ready', text: await compileApi.log(projectId, job.id) });
    } catch (error) {
      setLog({ state: 'error', text: errorMessage(error, 'Não foi possível carregar o registro.') });
    }
  };

  const copy = async (kind: 'report' | 'log', text: string) => {
    if (await copyText(text)) {
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 2000);
    }
  };

  const goTo = (target: CompileErrorLocation) => {
    if (showLocationInText(target)) onClose();
  };

  const askAssistant = () => {
    // Vai junto só o capítulo do erro (o usuário pode trocar por uma seção ou
    // pelo documento inteiro no "Enviar junto") e o próprio erro do PDF.
    const chapterId = location?.chapterId ?? null;
    prepareChatDraft(
      projectId,
      chapterId
        ? 'A geração do PDF falhou. Veja o erro e o capítulo anexados, explique o que está errado e me ajude a corrigir: '
        : 'A geração do PDF falhou. Veja o erro anexado, explique o que está errado e me ajude a corrigir: ',
      {
        attach: chapterId ? { kind: 'chapter', chapterId } : null,
        attachCompileError: true,
      },
    );
    useUiStore.getState().openPanel('assistant');
    onClose();
  };

  return (
    <div className="compile-error">
      {location ? (
        <section className="compile-error__where" aria-label="Onde está o erro">
          <p className="compile-error__place">
            <MapPin size={15} aria-hidden="true" />
            {locationLabel(location)}
          </p>
          {location.excerpt ? (
            <blockquote className="compile-error__excerpt">
              <Excerpt text={location.excerpt} highlight={highlight} />
            </blockquote>
          ) : null}
          {character ? (
            <p className="compile-error__character">
              Caractere: {character.invisible ? 'invisível' : <code>{character.char}</code>}{' '}
              <code>{character.codePoint}</code>
              {character.name ? ` — ${character.name}` : ''}
            </p>
          ) : null}
        </section>
      ) : null}

      {others.length > 0 ? (
        <details className="compile-error__occurrences">
          <summary>
            {others.length === 1
              ? 'O mesmo caractere aparece em mais 1 lugar'
              : `O mesmo caractere aparece em mais ${others.length} lugares`}
          </summary>
          <ul>
            {others.map((item, index) => (
              <li key={`${item.chapterId ?? item.area}-${index}`}>
                <span className="compile-error__occurrence-place">{locationLabel(item)}</span>
                <span className="compile-error__occurrence-text">
                  <Excerpt text={item.excerpt} highlight={highlight} />
                </span>
                {item.chapterId && canWrite ? (
                  <Button variant="ghost" size="sm" onClick={() => goTo(item)}>
                    Mostrar
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <div className="compile-error__actions">
        {location?.chapterId ? (
          <Button
            variant="outline"
            size="sm"
            iconLeft={<MapPin size={14} aria-hidden="true" />}
            onClick={() => goTo(location)}
          >
            Mostrar no texto
          </Button>
        ) : null}
        {details?.latexError ? (
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={showLatex}
            iconLeft={<Terminal size={14} aria-hidden="true" />}
            onClick={() => setShowLatex((value) => !value)}
          >
            {showLatex ? 'Ocultar erro do LaTeX' : 'Ver erro do LaTeX'}
          </Button>
        ) : null}
        {job.logAvailable ? (
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={log.state === 'ready'}
            iconLeft={<ScrollText size={14} aria-hidden="true" />}
            onClick={() => void toggleLog()}
            disabled={log.state === 'loading'}
          >
            {log.state === 'ready' ? 'Ocultar registro completo' : 'Registro completo'}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          iconLeft={copied === 'report' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          onClick={() => void copy('report', compileErrorReport(job))}
        >
          {copied === 'report' ? 'Copiado' : 'Copiar erro'}
        </Button>
        {assistantEnabled && canWrite ? (
          <Button
            variant="primary"
            size="sm"
            iconLeft={<Sparkles size={14} aria-hidden="true" />}
            onClick={askAssistant}
          >
            Pedir ajuda ao Assistente
          </Button>
        ) : null}
      </div>

      {showLatex && details?.latexError ? (
        <pre className="compile-error__log" aria-label="Erro do LaTeX">
          {details.latexError}
        </pre>
      ) : null}

      {log.state === 'loading' ? <p className="compile-error__hint">Carregando o registro…</p> : null}
      {log.state === 'error' ? (
        <p className="compile-error__hint" role="alert">
          {log.text}
        </p>
      ) : null}
      {log.state === 'ready' ? (
        <div className="compile-error__full">
          <div className="compile-error__full-head">
            <span>Registro completo da compilação</span>
            <Button
              variant="ghost"
              size="sm"
              iconLeft={copied === 'log' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              onClick={() => void copy('log', log.text)}
            >
              {copied === 'log' ? 'Copiado' : 'Copiar'}
            </Button>
          </div>
          <pre className="compile-error__log compile-error__log--full" aria-label="Registro completo da compilação">
            {log.text}
          </pre>
        </div>
      ) : null}
    </div>
  );
}
