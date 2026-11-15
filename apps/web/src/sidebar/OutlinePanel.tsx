import { useMemo, useState } from 'react';
import type { ChapterContent, ChapterSummary } from '@acadoc/shared';
import { Check, Copy, Image as ImageIcon, LayoutList, Sigma, Table2 } from 'lucide-react';
import { useToast } from '../ui';
import type { ChapterCounts } from '../editor/numbering';
import { REFERENCE_DRAG_TYPE, requestScrollTo } from './events';
import {
  buildOutline,
  buildOutlineElements,
  computeChapterNumbers,
  type OutlineElement,
  type OutlineHeading,
} from './outline';

export interface OutlinePanelProps {
  chapters: ChapterSummary[];
  activeChapterId: string | null;
  /** Conteúdo de cada capítulo incluído no PDF (o aberto com o documento vivo). */
  contents: Map<string, ChapterContent>;
  /** Quantidade de elementos numerados antes de cada capítulo. */
  offsets: Map<string, ChapterCounts>;
}

const ELEMENT_LABELS: Record<OutlineElement['kind'], string> = {
  figure: 'Figura',
  table: 'Tabela',
  chart: 'Quadro',
  equation: 'Equação',
};

const ZERO: ChapterCounts = { figure: 0, table: 0, chart: 0, equation: 0 };

const KIND_ORDER: Record<ChapterSummary['kind'], number> = { chapter: 0, appendix: 1, annex: 2 };

function elementIcon(kind: OutlineElement['kind']) {
  if (kind === 'table') return <Table2 size={15} aria-hidden="true" />;
  if (kind === 'chart') return <LayoutList size={15} aria-hidden="true" />;
  if (kind === 'equation') return <Sigma size={15} aria-hidden="true" />;
  return <ImageIcon size={15} aria-hidden="true" />;
}

interface ChapterOutline {
  chapter: ChapterSummary;
  headings: OutlineHeading[];
  elements: OutlineElement[];
}

/** Abre o ponto pedido: rola no capítulo aberto ou abre outro capítulo e rola até o alvo. */
function goTo(chapterId: string, activeChapterId: string | null, label: string | null, pos: number) {
  if (chapterId === activeChapterId) {
    requestScrollTo(label ? { label } : { pos });
    return;
  }
  window.dispatchEvent(new CustomEvent('acadoc:navigate', { detail: { chapterId, target: label } }));
}

/**
 * Estrutura de todo o documento que vai para o PDF, na ordem de leitura
 * (capítulos, apêndices, anexos): títulos numerados e figuras/tabelas/equações.
 */
export function OutlinePanel({ chapters, activeChapterId, contents, offsets }: OutlinePanelProps) {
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
        elements: buildOutlineElements(content, offsets.get(chapter.id) ?? ZERO),
      };
    });
  }, [chapters, contents, chapterNumbers, offsets]);

  const hasHeadings = outline.some((item) => item.headings.length > 0);
  const hasElements = outline.some((item) => item.elements.length > 0);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      toast.push('Referência copiada.');
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      toast.push('Não foi possível copiar a referência.', 'error');
    }
  };

  return (
    <div className="outline">
      <div className="panel-section">
        <p className="panel-group-label">Títulos</p>
        {!hasHeadings ? (
          <p className="panel-empty">Os títulos dos capítulos incluídos no PDF aparecem aqui.</p>
        ) : (
          <ul className="outline-list" aria-label="Títulos do documento">
            {outline.flatMap(({ chapter, headings }) =>
              headings.map((heading, index) => {
                const isChapterTitle = heading.level === 1;
                // Mesmo texto que a referência cruzada mostra no editor e no PDF.
                const kindLabel =
                  isChapterTitle && chapter.kind !== 'chapter'
                    ? chapterNumbers.get(chapter.id)?.label
                    : undefined;
                const reference = heading.number
                  ? `${kindLabel || `Seção ${heading.number}`}${heading.text ? ` – ${heading.text}` : ''}`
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
                      aria-label={`Ir para ${reference}`}
                      draggable={canDrag}
                      title={canDrag ? 'Clique para ir; arraste para inserir uma referência' : heading.text}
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
                      <span className="outline-item__text">{heading.text || '(sem título)'}</span>
                    </button>
                    <button
                      type="button"
                      className="outline-item__action"
                      aria-label={`Copiar referência de ${heading.text || 'título'}`}
                      title="Copiar referência"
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

      <div className="panel-section">
        <p className="panel-group-label">Figuras, tabelas e equações</p>
        {!hasElements ? (
          <p className="panel-empty">Nenhuma figura, tabela ou equação numerada no documento.</p>
        ) : (
          <ul className="outline-list" aria-label="Elementos numerados do documento">
            {outline.flatMap(({ chapter, elements }) =>
              elements.map((element) => {
                const label = `${ELEMENT_LABELS[element.kind]} ${element.number}`;
                return (
                  <li
                    key={`${chapter.id}-${element.label}-${element.number}`}
                    className={['outline-item', chapter.id === activeChapterId ? 'outline-item--active' : '']
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <button
                      type="button"
                      className="outline-item__button"
                      aria-label={`Ir para ${label}`}
                      title={element.caption ? `${label} — ${element.caption}` : label}
                      onClick={() => goTo(chapter.id, activeChapterId, element.label, element.pos)}
                    >
                      <span className="outline-item__icon">{elementIcon(element.kind)}</span>
                      <span className="outline-item__text">
                        <strong>{label}</strong>
                        {element.caption ? ` — ${element.caption}` : ''}
                      </span>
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
