import { Fragment, useId, useMemo, useState } from 'react';
import type { DocumentLanguage } from '@editmytex/shared';
import { Library, Search, X } from 'lucide-react';
import { useCommandContext } from '../commands/registry';
import { InfoTip } from '../ui';
import './writing.css';
import { GAP_MARKER, insertAcademicText } from './insertText';
import {
  filterPhrasebank,
  hasGap,
  phrasebankFor,
  phraseCount,
} from './phrasebank';
import { useDocumentLanguage } from './useDocumentLanguage';
import { t } from '@editmytex/shared';

export interface PhrasebankPanelProps {
  projectId: string;
  chapterId: string;
  /** Idioma do documento; quando omitido, é lido das configurações do projeto. */
  language?: DocumentLanguage;
}

function PhraseText({ phrase }: { phrase: string }) {
  const parts = phrase.split(GAP_MARKER);
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={index}>
          {part}
          {index < parts.length - 1 ? (
            <mark className="phrasebank__gap">{GAP_MARKER}</mark>
          ) : null}
        </Fragment>
      ))}
    </>
  );
}

/**
 * Banco de frases acadêmicas por função textual. A busca ignora acentos e o
 * clique insere a frase no cursor do capítulo ativo.
 */
export function PhrasebankPanel({ projectId, chapterId, language }: PhrasebankPanelProps) {
  const language_ = useDocumentLanguage(projectId, language);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const prefix = useId();
  const commandContext = useCommandContext();

  // O editor do capítulo aberto chega pelo contexto de comandos; se o painel
  // estiver em outro capítulo (troca em andamento), não usamos o editor errado.
  const editor =
    commandContext?.editor && (!chapterId || commandContext.chapterId === chapterId || !commandContext.chapterId)
      ? commandContext.editor
      : null;

  const categories = useMemo(() => phrasebankFor(language_), [language_]);
  const filtered = useMemo(() => filterPhrasebank(categories, query), [categories, query]);
  const total = phraseCount(categories);

  const handleInsert = (phrase: string) => {
    const inserted = insertAcademicText(phrase, chapterId, editor);
    if (!inserted) {
      setStatus(t('Abra um capítulo para inserir a frase no texto.'));
      return;
    }
    setStatus(
      hasGap(phrase)
        ? t('Frase inserida. Preencha a lacuna selecionada.')
        : t('Frase inserida no cursor.'),
    );
  };

  return (
    <section className="writing-panel phrasebank" aria-label={t('Banco de frases')}>
      <header className="writing-panel__header">
        <div className="writing-panel__heading">
          <h2 className="writing-panel__title">
            <Library size={18} aria-hidden="true" />
            {t('Banco de frases')}
          </h2>
          <InfoTip label={t('Sobre o banco de frases')}>
            {t('Clique para inserir no cursor. As lacunas {GAP_MARKER} ficam selecionadas para você preencher.', { GAP_MARKER })}
          </InfoTip>
        </div>
        <span className="writing-panel__count" aria-label={t('{total} frases disponíveis', { total })}>
          {t('{total} frases', { total })}
        </span>
      </header>

      <div className="phrasebank__search">
        <Search size={15} className="phrasebank__search-icon" aria-hidden="true" />
        <input
          type="search"
          className="phrasebank__search-input"
          aria-label={t('Buscar frases')}
          placeholder={t('Buscar por tema, verbo ou expressão…')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        {query ? (
          <button
            type="button"
            className="phrasebank__search-clear"
            aria-label={t('Limpar busca')}
            onClick={() => setQuery('')}
          >
            <X size={14} aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <p className="phrasebank__empty">{t('Nenhuma frase encontrada para “')}{query}”.</p>
      ) : (
        <div className="phrasebank__groups">
          {filtered.map((category) => {
            const headingId = `${prefix}-${category.id}`;
            return (
              <section
                key={category.id}
                className="phrasebank__group"
                aria-labelledby={headingId}
              >
                <h3 className="phrasebank__group-title" id={headingId}>
                  {category.label}
                </h3>
                <ul className="phrasebank__list">
                  {category.phrases.map((phrase) => (
                    <li key={phrase}>
                      <button
                        type="button"
                        className="phrasebank__phrase"
                        aria-label={t('Inserir frase: {phrase}', { phrase })}
                        onClick={() => handleInsert(phrase)}
                      >
                        <PhraseText phrase={phrase} />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      <p className="writing-panel__status" role="status" aria-live="polite">
        {status}
      </p>
    </section>
  );
}
