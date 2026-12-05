import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import type { Chapter } from '@editmytex/shared';
import { computeTextStats, readingMinutes, wordGoalProgress } from './stats';
import { useGoalCelebration } from '../lib/celebrate';
import { useToast } from '../ui';

export interface EditorStatusBarProps {
  editor: Editor;
  chapter: Pick<Chapter, 'wordGoal'> & { id?: string; title?: string };
}

function formatNumber(value: number): string {
  return value.toLocaleString('pt-BR');
}

/**
 * Rodapé do cartão do editor: palavras, caracteres, tempo de leitura e meta de
 * palavras do capítulo.
 *
 * O estado de salvamento fica só no indicador do cabeçalho: repetir "Salvo"
 * aqui não informa nada novo e disputa atenção com o texto.
 *
 * Exportado para poder ser montado também fora do `ChapterEditor`.
 */
export function EditorStatusBar({ editor, chapter }: EditorStatusBarProps) {
  const stats = useEditorState({
    editor,
    selector: ({ editor: current }) => computeTextStats(current.state.doc),
  });

  const goal = wordGoalProgress(stats.words, chapter.wordGoal);
  const toast = useToast();

  // Confetes ao cruzar a meta do capítulo enquanto escreve (uma vez por meta).
  useGoalCelebration(
    chapter.id && chapter.wordGoal ? `capitulo:${chapter.id}:${chapter.wordGoal}` : null,
    stats.words,
    chapter.wordGoal,
    () =>
      toast.push(
        `Meta atingida: ${formatNumber(chapter.wordGoal ?? 0)} palavras${chapter.title ? ` em “${chapter.title}”` : ''}. Parabéns!`,
      ),
  );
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
    </div>
  );
}
