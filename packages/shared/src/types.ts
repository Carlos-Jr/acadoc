/**
 * Modelo de dados do Acadoc.
 *
 * O conteúdo de cada capítulo é armazenado como um documento ProseMirror/TipTap
 * (JSON). O usuário nunca vê Markdown nem LaTeX: o Markdown (dialeto Pandoc) é
 * gerado apenas no momento da compilação do PDF.
 */

// ---------------------------------------------------------------------------
// Usuários
// ---------------------------------------------------------------------------

export type UserRole = 'admin' | 'user';

export interface User {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  createdAt: string; // ISO 8601
}

// ---------------------------------------------------------------------------
// Conteúdo do editor (subconjunto do JSON do TipTap usado pelo Acadoc)
// ---------------------------------------------------------------------------

export interface DocMark {
  type: 'bold' | 'italic' | 'underline' | 'strike' | 'code' | 'link' | 'highlight' | 'textStyle' | 'subscript' | 'superscript';
  attrs?: Record<string, unknown>;
}

export interface DocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: DocNode[];
  marks?: DocMark[];
  text?: string;
}

/**
 * Nós personalizados (atributos obrigatórios):
 *
 * - `figure`        (bloco)  { imageId: string; caption: string; label: string; width: number /* % da largura, 10-100 *\/ }
 * - `mathBlock`     (bloco)  { latex: string; label: string | null }
 * - `mathInline`    (inline) { latex: string }
 * - `citation`      (inline) { keys: string[]; mode: 'parenthetical' | 'narrative'; locator: string | null }
 * - `crossRef`      (inline) { target: string } // label de figura, tabela ou equação
 * - `table`         (bloco)  nó padrão do TipTap; atributos extras { caption: string; label: string | null }
 *
 * Nós padrão: doc, paragraph, heading{level 1-4}, text, bulletList, orderedList,
 * listItem, blockquote, codeBlock, hardBreak, horizontalRule, tableRow,
 * tableHeader, tableCell. O nível 1 de heading é o título do capítulo.
 */
export type ChapterContent = DocNode; // sempre { type: 'doc', content: [...] }

export const EMPTY_DOC: ChapterContent = { type: 'doc', content: [{ type: 'paragraph' }] };

// ---------------------------------------------------------------------------
// Projeto
// ---------------------------------------------------------------------------

export interface ProjectSummary {
  id: string;
  title: string;
  template: TemplateId;
  updatedAt: string;
}

export interface Chapter {
  id: string;
  projectId: string;
  title: string;
  position: number;
  /** Incluir este capítulo no PDF. */
  included: boolean;
  content: ChapterContent;
  updatedAt: string;
}

export type ChapterSummary = Omit<Chapter, 'content'>;

export interface ImageAsset {
  id: string;
  projectId: string;
  /** Nome original do arquivo, ex.: arquitetura.png */
  filename: string;
  mimeType: string;
  /** Label padrão sugerido ao inserir a figura, ex.: fig-arquitetura */
  defaultLabel: string;
  /** Legenda padrão sugerida ao inserir a figura */
  defaultCaption: string;
  size: number;
  createdAt: string;
}

export type BibEntryType =
  | 'article' | 'book' | 'inbook' | 'incollection' | 'inproceedings'
  | 'mastersthesis' | 'phdthesis' | 'techreport' | 'misc' | 'online' | 'unpublished';

export interface BibEntry {
  id: string;
  projectId: string;
  /** Chave de citação BibTeX única no projeto, ex.: vaswani2017 */
  key: string;
  type: BibEntryType;
  /** Campos BibTeX (author, title, year, journal, booktitle, publisher, url, doi, pages, volume, number...) */
  fields: Record<string, string>;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Configurações do documento
// ---------------------------------------------------------------------------

export type TemplateId = 'artigo' | 'tcc' | 'dissertacao' | 'tese';

export interface AcademicInfo {
  title: string;
  subtitle: string;
  authors: string[];
  advisor: string;
  coAdvisor: string;
  institution: string;
  faculty: string;
  program: string; // curso / programa de pós-graduação
  city: string;
  year: string;
  /** Texto de natureza do trabalho na folha de rosto (gerado pelo modelo se vazio) */
  preamble: string;
  abstractPt: string;
  keywordsPt: string[];
  abstractEn: string;
  keywordsEn: string[];
}

export interface DocumentElements {
  cover: boolean;          // capa
  titlePage: boolean;      // folha de rosto
  abstract: boolean;       // resumo / abstract
  toc: boolean;            // sumário
  listOfFigures: boolean;  // lista de figuras
  listOfTables: boolean;   // lista de tabelas
  bibliography: boolean;   // referências
}

export type CitationStyle = 'abnt' | 'apa' | 'ieee';

export interface DocumentSettings {
  template: TemplateId;
  info: AcademicInfo;
  elements: DocumentElements;
  citationStyle: CitationStyle;
  fontSize: 10 | 11 | 12;
  lineSpacing: 1 | 1.5 | 2;
  paper: 'a4' | 'letter';
}

export interface Project extends ProjectSummary {
  settings: DocumentSettings;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// Compilação
// ---------------------------------------------------------------------------

export type CompileStatus = 'queued' | 'running' | 'success' | 'error';

export interface CompileJob {
  id: string;
  projectId: string;
  status: CompileStatus;
  /** Mensagem amigável ao usuário (nunca o log bruto do LaTeX) */
  message: string | null;
  createdAt: string;
  finishedAt: string | null;
}
