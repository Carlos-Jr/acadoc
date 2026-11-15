import { useMemo, useState } from 'react';
import type { ChapterContent, ChapterSummary } from '@acadoc/shared';
import { Check, Copy, Image as ImageIcon, Sigma, Table2 } from 'lucide-react';
import { useToast } from '../ui';
import type { ChapterCounts } from '../editor/numbering';
import { REFERENCE_DRAG_TYPE, requestScrollTo } from './events';
import {
  buildOutline,
  buildOutlineElements,
  computeChapterNumbers,
  type OutlineElement,
} from './outline';

export interface OutlinePanelProps {
  chapters: ChapterSummary[];
  activeChapterId: string | null;
  content: ChapterContent | null;
  /** Quantidade de elementos numerados antes do capítulo aberto. */
  offsets: Map<string, ChapterCounts>;
}

const ELEMENT_LABELS: Record<OutlineElement['kind'], string> = {
  figure: 'Figura',
  table: 'Tabela',
  equation: 'Equação',
};

function elementIcon(kind: OutlineElement['kind']) {
  if (kind === 'table') return <Table2 size={15} aria-hidden="true" />;
  if (kind === 'equation') return <Sigma size={15} aria-hidden="true" />;
  return <ImageIcon size={15} aria-hidden="true" />;
}

/** Estrutura do capítulo: títulos numerados e figuras/tabelas/equações. */
export function OutlinePanel({ chapters, activeChapterId, content, offsets }: OutlinePanelProps) {
  const toast = useToast();
  const [copied, setCopied] = useState<string | null>(null);

  const chapterNumbers = useMemo(() => computeChapterNumbers(chapters), [chapters]);
  const prefix = activeChapterId ? (chapterNumbers.get(activeChapterId)?.prefix ?? '') : '';
  const headings = useMemo(() => buildOutline(content, prefix), [content, prefix]);
  const elements = useMemo(
    () => buildOutlineElements(content, activeChapterId ? (offsets.get(activeChapterId) ?? { figure: 0, table: 0, equation: 0 }) : { figure: 0, table: 0, equation: 0 }),
    [content, offsets, activeChapterId],
  );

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
        {headings.length === 0 ? (
          <p className="panel-empty">Abra um capítulo com títulos para ver a estrutura.</p>
        ) : (
          <ul className="outline-list" aria-label="Títulos do capítulo">
            {headings.map((heading, index) => {
              const reference = heading.number
                ? `Seção ${heading.number}${heading.text ? ` – ${heading.text}` : ''}`
                : heading.text;
              const canDrag = Boolean(heading.label);
              return (
                <li
                  key={`${heading.pos}-${index}`}
                  className={`outline-item outline-item--level-${heading.level}`}
                >
                  <button
                    type="button"
                    className="outline-item__button"
                    aria-label={`Ir para ${reference}`}
                    draggable={canDrag}
                    title={canDrag ? 'Arraste para inserir uma referência' : heading.text}
                    onDragStart={(event) => {
                      if (!heading.label) {
                        event.preventDefault();
                        return;
                      }
                      event.dataTransfer.effectAllowed = 'copy';
                      event.dataTransfer.setData(REFERENCE_DRAG_TYPE, heading.label);
                      event.dataTransfer.setData('text/plain', reference);
                    }}
                    onClick={() => {
                      if (heading.label) requestScrollTo({ label: heading.label });
                      else requestScrollTo({ pos: heading.pos });
                    }}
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
            })}
          </ul>
        )}
      </div>

      <div className="panel-section">
        <p className="panel-group-label">Figuras, tabelas e equações</p>
        {elements.length === 0 ? (
          <p className="panel-empty">Nenhuma figura, tabela ou equação numerada neste capítulo.</p>
        ) : (
          <ul className="outline-list" aria-label="Elementos numerados do capítulo">
            {elements.map((element) => {
              const label = `${ELEMENT_LABELS[element.kind]} ${element.number}`;
              return (
                <li key={`${element.label}-${element.number}`} className="outline-item">
                  <button
                    type="button"
                    className="outline-item__button"
                    aria-label={`Ir para ${label}`}
                    title={element.caption ? `${label} — ${element.caption}` : label}
                    onClick={() => requestScrollTo({ label: element.label })}
                  >
                    <span className="outline-item__icon">{elementIcon(element.kind)}</span>
                    <span className="outline-item__text">
                      <strong>{label}</strong>
                      {element.caption ? ` — ${element.caption}` : ''}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
