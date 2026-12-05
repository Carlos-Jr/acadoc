import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import { ChevronDown, ChevronUp, Replace, ReplaceAll, X } from 'lucide-react';
import { getFindState } from './find/findReplace';
import { t } from '@editmytex/shared';

export interface FindReplaceBarProps {
  editor: Editor;
  mode: 'find' | 'replace';
  onModeChange: (mode: 'find' | 'replace') => void;
  onClose: () => void;
}

/**
 * Barra flutuante de localizar/substituir (Ctrl+F / Ctrl+H).
 *
 * Mostra a contagem de ocorrências, permite diferenciar maiúsculas e navegar
 * entre os destaques no texto.
 */
export function FindReplaceBar({ editor, mode, onModeChange, onClose }: FindReplaceBarProps) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const find = getFindState(current);
      return {
        query: find.query,
        caseSensitive: find.caseSensitive,
        total: find.matches.length,
        index: find.index,
      };
    },
  });
  const [replacement, setReplacement] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [mode]);

  const current = state.index >= 0 ? state.index + 1 : state.total > 0 ? 1 : 0;
  const hasMatches = state.total > 0;

  return (
    <div className="find-bar" role="search" aria-label={t('Localizar e substituir')}>
      <div className="find-bar__row">
        <label className="find-bar__field">
          <span className="visually-hidden">{t('Localizar')}</span>
          <input
            ref={inputRef}
            type="text"
            placeholder={t('Localizar no capítulo')}
            aria-label={t('Localizar no capítulo')}
            value={state.query}
            onChange={(event) =>
              editor.commands.setFindQuery({
                query: event.target.value,
                caseSensitive: state.caseSensitive,
              })
            }
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                if (event.shiftKey) editor.commands.findPrevious();
                else editor.commands.findNext();
              } else if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
              }
            }}
          />
          <span className="find-bar__count" aria-live="polite">
            {state.query
              ? hasMatches
                ? t('{current} de {total}', { current, total: state.total })
                : t('Nenhum resultado')
              : ''}
          </span>
        </label>

        <button
          type="button"
          className="find-bar__button"
          aria-label={t('Ocorrência anterior')}
          title={t('Ocorrência anterior (Shift+Enter)')}
          disabled={!hasMatches}
          onClick={() => editor.commands.findPrevious()}
        >
          <ChevronUp size={16} />
        </button>
        <button
          type="button"
          className="find-bar__button"
          aria-label={t('Próxima ocorrência')}
          title={t('Próxima ocorrência (Enter)')}
          disabled={!hasMatches}
          onClick={() => editor.commands.findNext()}
        >
          <ChevronDown size={16} />
        </button>
        <button
          type="button"
          className={[
            'find-bar__button',
            'find-bar__button--text',
            state.caseSensitive ? 'find-bar__button--active' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-label={t('Diferenciar maiúsculas de minúsculas')}
          aria-pressed={state.caseSensitive}
          title={t('Diferenciar maiúsculas de minúsculas')}
          onClick={() =>
            editor.commands.setFindQuery({
              query: state.query,
              caseSensitive: !state.caseSensitive,
            })
          }
        >
          {t('Aa')}
        </button>
        <button
          type="button"
          className={[
            'find-bar__button',
            'find-bar__button--text',
            mode === 'replace' ? 'find-bar__button--active' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-label={t('Mostrar substituição')}
          aria-pressed={mode === 'replace'}
          title={t('Substituir (Ctrl+H)')}
          onClick={() => onModeChange(mode === 'replace' ? 'find' : 'replace')}
        >
          <Replace size={15} />
        </button>
        <button
          type="button"
          className="find-bar__button"
          aria-label={t('Fechar localizar')}
          title={t('Fechar (Esc)')}
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </div>

      {mode === 'replace' ? (
        <div className="find-bar__row">
          <label className="find-bar__field">
            <span className="visually-hidden">{t('Substituir por')}</span>
            <input
              type="text"
              placeholder={t('Substituir por')}
              aria-label={t('Substituir por')}
              value={replacement}
              onChange={(event) => setReplacement(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  editor.commands.replaceFindMatch(replacement);
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  onClose();
                }
              }}
            />
          </label>
          <button
            type="button"
            className="find-bar__button find-bar__button--text"
            aria-label={t('Substituir')}
            title={t('Substituir a ocorrência atual')}
            disabled={!hasMatches}
            onClick={() => editor.commands.replaceFindMatch(replacement)}
          >
            <Replace size={15} /> {t('Substituir')}
          </button>
          <button
            type="button"
            className="find-bar__button find-bar__button--text"
            aria-label={t('Substituir tudo')}
            title={t('Substituir todas as ocorrências')}
            disabled={!hasMatches}
            onClick={() => editor.commands.replaceAllFindMatches(replacement)}
          >
            <ReplaceAll size={15} /> {t('Tudo')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
