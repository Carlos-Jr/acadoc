import { useMemo, useState } from 'react';
import type { ChapterContent, ChapterSummary } from '@editmytex/shared';
import { Check, Copy } from 'lucide-react';
import { useToast } from '../ui';
import type { ChapterCounts } from '../editor/numbering';
import { REFERENCE_DRAG_TYPE, requestScrollTo } from './events';
import {
  buildOutline,
  computeChapterNumbers,
  type OutlineHeading,
} from './outline';
import { t } from '@editmytex/shared';

export interface OutlinePanelProps {
  chapters: ChapterSummary[];
  activeChapterId: string | null;
  /** Conteúdo de cada capítulo incluído no PDF (o aberto com o documento vivo). */
  contents: Map<string, ChapterContent>;
  /**
   * Quantidade de elementos numerados antes de cada capítulo.
   * Mantido para os chamadores existentes; a Estrutura mostra só títulos.
   */
  offsets?: Map<string, ChapterCounts>;
}

const KIND_ORDER: Record<ChapterSummary['kind'], number> = { chapter: 0, appendix: 1, annex: 2 };

interface ChapterOutline {
  chapter: ChapterSummary;
  headings: OutlineHeading[];
}

/** Abre o ponto pedido: rola no capítulo aberto ou abre outro capítulo e rola até o alvo. */
function goTo(chapterId: string, activeChapterId: string | null, label: string | null, pos: number) {
  if (chapterId === activeChapterId) {
    requestScrollTo(label ? { label } : { pos });
    return;
  }
  window.dispatchEvent(new CustomEvent('editmytex:navigate', { detail: { chapterId, target: label } }));
}

/**
 * Estrutura de todo o documento que vai para o PDF, na ordem de leitura
 * (capítulos, apêndices, anexos): só os títulos numerados.
 */
export function OutlinePanel({ chapters, activeChapterId, contents }: OutlinePanelProps) {
  const toast = useToast();
  const [copied, setCopied] = useState<string | null>(null);

  const chapterNumbers = useMemo(() => computeChapterNumbers(chapters), [chapters]);

  const outline = useMemo<ChapterOutline[]>(() => {
    const included = chapters
      .filter((chapter) => chapter.included)
      .map((chapter, index) => ({ chapter, index }))
      .sort((a, b) => KIND_ORDER[a.chapter.kind] - KIND_ORDER[b.chapter.kind] || a.index - b.index)
      .map(({ chapter }) => chapter);
    return included.map((chapter) => {
      const content = contents.get(chapter.id) ?? null;
      const prefix = chapterNumbers.get(chapter.id)?.prefix ?? '';
      return {
        chapter,
        headings: buildOutline(content, prefix),
      };
    });
  }, [chapters, contents, chapterNumbers]);

  const hasHeadings = outline.some((item) => item.headings.length > 0);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      toast.push(t('Referência copiada.'));
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      toast.push(t('Não foi possível copiar a referência.'), 'error');
    }
  };

  return (
    <div className="outline">
      <div className="panel-section">
        <p className="panel-group-label">{t('Títulos')}</p>
        {!hasHeadings ? (
          <p className="panel-empty">{t('Os títulos dos capítulos incluídos no PDF aparecem aqui.')}</p>
        ) : (
          <ul className="outline-list" aria-label={t('Títulos do documento')}>
            {outline.flatMap(({ chapter, headings }) =>
              headings.map((heading, index) => {
                const isChapterTitle = heading.level === 1;
                // Mesmo texto que a referência cruzada mostra no editor e no PDF.
                const kindLabel =
                  isChapterTitle && chapter.kind !== 'chapter'
                    ? chapterNumbers.get(chapter.id)?.label
                    : undefined;
                const reference = heading.number
                  ? `${kindLabel || t('Seção {number}', { number: heading.number })}${heading.text ? ` – ${heading.text}` : ''}`
                  : heading.text;
                const canDrag = Boolean(heading.label);
                const active = chapter.id === activeChapterId;
                return (
                  <li
                    key={`${chapter.id}-${heading.pos}-${index}`}
                    className={[
                      'outline-item',
                      `outline-item--level-${heading.level}`,
                      isChapterTitle ? 'outline-item--chapter' : '',
                      active ? 'outline-item--active' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    aria-current={isChapterTitle && active ? 'true' : undefined}
                  >
                    <button
                      type="button"
                      className="outline-item__button"
                      aria-label={t('Ir para {reference}', { reference })}
                      draggable={canDrag}
                      title={canDrag ? t('Clique para ir; arraste para inserir uma referência') : heading.text}
                      onDragStart={(event) => {
                        if (!heading.label) {
                          event.preventDefault();
                          return;
                        }
                        event.dataTransfer.effectAllowed = 'copy';
                        event.dataTransfer.setData(REFERENCE_DRAG_TYPE, heading.label);
                        event.dataTransfer.setData('text/plain', reference);
                      }}
                      onClick={() => goTo(chapter.id, activeChapterId, heading.label, heading.pos)}
                    >
                      {heading.number ? (
                        <span className="outline-item__number">{heading.number}</span>
                      ) : null}
                      <span className="outline-item__text">{heading.text || t('(sem título)')}</span>
                    </button>
                    <button
                      type="button"
                      className="outline-item__action"
                      aria-label={t('Copiar referência de {0}', { 0: heading.text || t('título') })}
                      title={t('Copiar referência')}
                      onClick={() => void copy(reference)}
                    >
                      {copied === reference ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                  </li>
                );
              }),
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
