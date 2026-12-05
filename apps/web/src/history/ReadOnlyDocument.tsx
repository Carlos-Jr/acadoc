/**
 * Renderização somente leitura do conteúdo de um capítulo, usada no histórico.
 *
 * Reproduz o que o autor vê no editor — parágrafos, títulos, listas, figuras
 * com legenda e fonte, equações com KaTeX, tabelas e chips de citação,
 * referência e sigla — sem nenhuma edição.
 */
import { Fragment, type ReactNode } from 'react';
import { Lightbulb } from 'lucide-react';
import {
  t,
  DEFAULT_FIGURE_SOURCE,
  formatCitation,
  type BibEntryInput,
  type ChapterContent,
  type CitationStyle,
  type DocMark,
  type DocNode,
  type DocumentTerms,
} from '@editmytex/shared';
import { imagePreviewUrl } from '../api/client';
import { Katex } from '../editor/katex';

export interface ReadOnlyDocumentProps {
  projectId: string;
  content: ChapterContent;
  bib: BibEntryInput[];
  acronyms: Array<{ key: string; long: string }>;
  style: CitationStyle;
  terms: DocumentTerms;
  /** O título do capítulo já aparece no cabeçalho da visualização (heading nível 1). */
  hideLeadingHeading?: boolean;
}

interface FootnoteItem {
  number: number;
  text: string;
}

interface RenderContext {
  projectId: string;
  bib: BibEntryInput[];
  acronyms: Array<{ key: string; long: string }>;
  style: CitationStyle;
  terms: DocumentTerms;
  footnotes: FootnoteItem[];
  seenAcronyms: Set<string>;
  /** Ordem da primeira citação (estilos numéricos: ABNT numérico e IEEE). */
  citationNumbers: Map<string, number>;
}

/** Numera as chaves pela ordem da primeira citação no conteúdo exibido. */
function firstCitationOrder(content: DocNode): Map<string, number> {
  const numbers = new Map<string, number>();
  const visit = (node: DocNode) => {
    if (node.type === 'citation' && Array.isArray(node.attrs?.keys)) {
      for (const key of node.attrs.keys as unknown[]) {
        if (typeof key === 'string' && key && !numbers.has(key)) numbers.set(key, numbers.size + 1);
      }
    }
    node.content?.forEach(visit);
  };
  visit(content);
  return numbers;
}

function applyMark(element: ReactNode, mark: DocMark, key: number): ReactNode {
  switch (mark.type) {
    case 'bold':
      return <strong key={key}>{element}</strong>;
    case 'italic':
      return <em key={key}>{element}</em>;
    case 'underline':
      return <u key={key}>{element}</u>;
    case 'strike':
      return <s key={key}>{element}</s>;
    case 'code':
      return <code key={key}>{element}</code>;
    case 'highlight':
      return <mark key={key}>{element}</mark>;
    case 'subscript':
      return <sub key={key}>{element}</sub>;
    case 'superscript':
      return <sup key={key}>{element}</sup>;
    case 'link': {
      const href = typeof mark.attrs?.href === 'string' ? mark.attrs.href : '#';
      return (
        <a key={key} href={href} target="_blank" rel="noreferrer">
          {element}
        </a>
      );
    }
    case 'textStyle': {
      const color = typeof mark.attrs?.color === 'string' ? mark.attrs.color : null;
      return color ? (
        <span key={key} style={{ color }}>
          {element}
        </span>
      ) : (
        <Fragment key={key}>{element}</Fragment>
      );
    }
    case 'pending':
      return (
        <span key={key} className="history-pending" title={t('Trecho marcado como pendente de revisão')}>
          {element}
        </span>
      );
    default:
      return element;
  }
}

function renderTextNode(node: DocNode, key: number): ReactNode {
  let element: ReactNode = node.text ?? '';
  (node.marks ?? []).forEach((mark, index) => {
    element = applyMark(element, mark, index);
  });
  return <Fragment key={key}>{element}</Fragment>;
}

function citationNode(node: DocNode, context: RenderContext, key: number): ReactNode {
  const keys = (node.attrs?.keys as string[] | undefined) ?? [];
  const mode = node.attrs?.mode === 'narrative' ? 'narrative' : 'parenthetical';
  const locator = typeof node.attrs?.locator === 'string' ? node.attrs.locator : null;
  const entries = keys
    .map((citationKey) => context.bib.find((entry) => entry.key === citationKey))
    .filter((entry): entry is BibEntryInput => Boolean(entry));
  const missing = keys.filter(
    (citationKey) => !context.bib.some((entry) => entry.key === citationKey),
  );

  if (missing.length > 0) {
    return (
      <span
        key={key}
        className="citation-chip citation-chip--warning"
        title={t('Sem referência para: {0}', { 0: missing.join(', ') })}
      >
        {missing.join('; ')}
      </span>
    );
  }

  const text = formatCitation(entries, {
    mode,
    style: context.style,
    locator,
    numbers: context.citationNumbers,
  });
  return (
    <span
      key={key}
      className={['citation-chip', mode === 'narrative' ? 'citation-chip--narrative' : '']
        .filter(Boolean)
        .join(' ')}
    >
      {text}
    </span>
  );
}

function crossRefNode(node: DocNode, context: RenderContext, key: number): ReactNode {
  const target = String(node.attrs?.target ?? '');
  const prefix = target.slice(0, 3);
  const term =
    prefix === 'fig'
      ? context.terms.figure
      : prefix === 'tab'
        ? context.terms.table
        : prefix === 'eq'
          ? context.terms.equation
          : context.terms.section;
  return (
    <span key={key} className="cross-ref history-crossref" title={target}>
      {term}
    </span>
  );
}

function acronymNode(node: DocNode, context: RenderContext, key: number): ReactNode {
  const acronymKey = String(node.attrs?.key ?? '');
  const acronym = context.acronyms.find((item) => item.key === acronymKey);
  const first = !context.seenAcronyms.has(acronymKey);
  if (first) context.seenAcronyms.add(acronymKey);
  const text = first && acronym ? `${acronym.long} (${acronymKey})` : acronymKey;
  return (
    <abbr key={key} className="history-acronym" title={acronym?.long ?? acronymKey}>
      {text}
    </abbr>
  );
}

function footnoteNode(node: DocNode, context: RenderContext, key: number): ReactNode {
  const text = String(node.attrs?.text ?? '');
  const number = context.footnotes.length + 1;
  context.footnotes.push({ number, text });
  return (
    <sup key={key} className="history-footnote" title={text}>
      {number}
    </sup>
  );
}

function renderInline(nodes: DocNode[] | undefined, context: RenderContext): ReactNode[] {
  return (nodes ?? []).map((node, index) => {
    switch (node.type) {
      case 'text':
        return renderTextNode(node, index);
      case 'hardBreak':
        return <br key={index} />;
      case 'citation':
        return citationNode(node, context, index);
      case 'crossRef':
        return crossRefNode(node, context, index);
      case 'acronym':
        return acronymNode(node, context, index);
      case 'footnote':
        return footnoteNode(node, context, index);
      case 'mathInline':
        return <Katex key={index} latex={String(node.attrs?.latex ?? '')} />;
      default:
        return <Fragment key={index}>{renderInline(node.content, context)}</Fragment>;
    }
  });
}

function renderBlock(node: DocNode, context: RenderContext, key: number): ReactNode {
  switch (node.type) {
    case 'heading': {
      const level = Number(node.attrs?.level ?? 1);
      const content = renderInline(node.content, context);
      if (level <= 1) return <h1 key={key}>{content}</h1>;
      if (level === 2) return <h2 key={key}>{content}</h2>;
      if (level === 3) return <h3 key={key}>{content}</h3>;
      return <h4 key={key}>{content}</h4>;
    }
    case 'paragraph':
      return <p key={key}>{renderInline(node.content, context)}</p>;
    case 'bulletList':
      return (
        <ul key={key}>
          {(node.content ?? []).map((item, index) => (
            <li key={index}>{renderInline(item.content?.[0]?.content ?? item.content, context)}</li>
          ))}
        </ul>
      );
    case 'orderedList':
      return (
        <ol key={key}>
          {(node.content ?? []).map((item, index) => (
            <li key={index}>{renderInline(item.content?.[0]?.content ?? item.content, context)}</li>
          ))}
        </ol>
      );
    case 'blockquote':
      return <blockquote key={key}>{renderInline(node.content, context)}</blockquote>;
    case 'codeBlock':
      return (
        <pre key={key} className="history-code">
          <code>{(node.content ?? []).map((child) => child.text ?? '').join('')}</code>
        </pre>
      );
    case 'horizontalRule':
      return <hr key={key} />;
    case 'figure': {
      const imageId = String(node.attrs?.imageId ?? '');
      const caption = String(node.attrs?.caption ?? '');
      const width = Number(node.attrs?.width ?? 80);
      const source = String(node.attrs?.source ?? '').trim() || DEFAULT_FIGURE_SOURCE;
      return (
        <figure key={key} className="history-figure">
          {imageId ? (
            <img
              src={imagePreviewUrl(context.projectId, imageId)}
              alt={caption || t('Figura do capítulo')}
              style={{ width: `${Math.min(100, Math.max(10, width))}%` }}
            />
          ) : (
            <div className="history-figure__missing">{t('Figura sem imagem')}</div>
          )}
          <figcaption>
            <span className="history-figure__caption">
              <span className="history-figure__prefix">{context.terms.figure}.</span> {caption}
            </span>
            <span className="history-figure__source">
              {context.terms.source}: {source}
            </span>
          </figcaption>
        </figure>
      );
    }
    case 'table': {
      const caption = String(node.attrs?.caption ?? '');
      const source = String(node.attrs?.source ?? '').trim() || DEFAULT_FIGURE_SOURCE;
      const rows = node.content ?? [];
      return (
        <div key={key} className="history-table-wrap">
          <table className="history-table">
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {(row.content ?? []).map((cell, cellIndex) => {
                    const content = renderInline(cell.content, context);
                    return cell.type === 'tableHeader' ? (
                      <th key={cellIndex}>{content}</th>
                    ) : (
                      <td key={cellIndex}>{content}</td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="history-table__caption">
            <span className="history-figure__prefix">
              {node.attrs?.variant === 'chart' ? context.terms.chart : context.terms.table}.
            </span>{' '}
            {caption}
            <span className="history-figure__source">
              {context.terms.source}: {source}
            </span>
          </p>
        </div>
      );
    }
    case 'mathBlock': {
      const latex = String(node.attrs?.latex ?? '');
      const label = node.attrs?.label ? String(node.attrs.label) : null;
      return (
        <div key={key} className="history-equation">
          <Katex latex={latex} display />
          {label ? <span className="history-equation__label">{label}</span> : null}
        </div>
      );
    }
    case 'hint':
      return (
        <p key={key} className="history-hint">
          <Lightbulb size={15} aria-hidden="true" />
          <span>{String(node.attrs?.text ?? '')}</span>
        </p>
      );
    case 'tableRow':
      return <Fragment key={key}>{renderInline(node.content, context)}</Fragment>;
    default:
      return <Fragment key={key}>{renderInline(node.content, context)}</Fragment>;
  }
}

export function ReadOnlyDocument({
  projectId,
  content,
  bib,
  acronyms,
  style,
  terms,
  hideLeadingHeading = false,
}: ReadOnlyDocumentProps) {
  const context: RenderContext = {
    projectId,
    bib,
    acronyms,
    style,
    terms,
    footnotes: [],
    seenAcronyms: new Set<string>(),
    citationNumbers: firstCitationOrder(content),
  };

  const nodes = content.content ?? [];
  const first = nodes[0];
  const start =
    hideLeadingHeading && first?.type === 'heading' && Number(first.attrs?.level ?? 1) === 1
      ? 1
      : 0;
  const blocks = nodes.slice(start).map((node, index) => renderBlock(node, context, index));

  return (
    <article className="history-reader">
      {blocks}
      {context.footnotes.length > 0 ? (
        <section className="history-reader__footnotes" aria-label={t('Notas de rodapé')}>
          <ol>
            {context.footnotes.map((footnote) => (
              <li key={footnote.number}>{footnote.text}</li>
            ))}
          </ol>
        </section>
      ) : null}
    </article>
  );
}
