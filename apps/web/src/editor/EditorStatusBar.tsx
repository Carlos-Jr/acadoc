import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { Chapter } from '@acadoc/shared';
import { Check, CircleAlert, Loader2 } from 'lucide-react';
import { computeTextStats, readingMinutes, wordGoalProgress } from './stats';
import type { SaveState } from './useChapterAutosave';

export interface EditorStatusBarProps {
  editor: Editor;
  chapter: Pick<Chapter, 'wordGoal'> & { title?: string };
  saveState?: SaveState;
}

function formatNumber(value: number): string {
  return value.toLocaleString('pt-BR');
}

/**
 * Rodapé do cartão do editor: palavras, caracteres, tempo de leitura, meta de
 * palavras do capítulo e estado de salvamento.
 *
 * Exportado para poder ser montado também fora do `ChapterEditor`.
 */
export function EditorStatusBar({ editor, chapter, saveState }: EditorStatusBarProps) {
  const stats = useEditorState({
    editor,
    selector: ({ editor: current }) => computeTextStats(current.state.doc),
  });

  const goal = wordGoalProgress(stats.words, chapter.wordGoal);
  const minutes = readingMinutes(stats.words);

  return (
    <div className="editor-status" role="status" aria-label="Estatísticas do capítulo">
      <div className="editor-status__counts">
        <span>
          <strong>{formatNumber(stats.words)}</strong>{' '}
          {stats.words === 1 ? 'palavra' : 'palavras'}
        </span>
        <span className="editor-status__separator" aria-hidden="true">
          ·
        </span>
        <span>
          <strong>{formatNumber(stats.characters)}</strong>{' '}
          {stats.characters === 1 ? 'caractere' : 'caracteres'}
        </span>
        <span className="editor-status__separator" aria-hidden="true">
          ·
        </span>
        <span>{minutes === 0 ? 'menos de 1 min de leitura' : `~${minutes} min de leitura`}</span>
      </div>

      {goal ? (
        <div className="editor-status__goal" aria-label="Meta de palavras do capítulo">
          <span className="editor-status__goal-label">
            Meta: {formatNumber(goal.words)} de {formatNumber(goal.goal)} palavras ({goal.percent}%)
          </span>
          <span
            className={[
              'editor-status__progress',
              goal.reached ? 'editor-status__progress--done' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={goal.percent}
          >
            <span className="editor-status__progress-fill" style={{ width: `${goal.percent}%` }} />
          </span>
        </div>
      ) : null}

      {saveState ? (
        <span
          className={[
            'editor-status__save',
            saveState === 'error' ? 'editor-status__save--error' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {saveState === 'saved' ? (
            <>
              <Check size={14} aria-hidden="true" /> Salvo
            </>
          ) : saveState === 'saving' ? (
            <>
              <Loader2 size={14} aria-hidden="true" className="spin" /> Salvando…
            </>
          ) : (
            <>
              <CircleAlert size={14} aria-hidden="true" /> Erro ao salvar
            </>
          )}
        </span>
      ) : null}
    </div>
  );
}
