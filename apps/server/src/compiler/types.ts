import type {
  Acronym,
  BibEntry,
  Chapter,
  CompileErrorDetails,
  CompileMode,
  ImageAsset,
  Project,
} from '@editmytex/shared';
import type { PdfEngine } from '../config.js';

export interface CompilerConfig {
  pandocBin: string;
  /** Motor usado pelo Pandoc: pdflatex, xelatex ou tectonic (XeTeX). */
  pdfEngine: PdfEngine;
  tectonicBin: string;
  /** Diretório com academic.latex e csl/ */
  templatesDir: string;
  /** Tempo máximo de compilação em ms */
  timeoutMs: number;
}

export interface CompileInput {
  project: Project;
  /** Somente capítulos incluídos, já na ordem final */
  chapters: Chapter[];
  /** Imagens do projeto com o caminho absoluto do arquivo no disco */
  images: (ImageAsset & { path: string })[];
  bib: BibEntry[];
  /**
   * Siglas do projeto (opcional; o S1 preenche em routes/compile.ts).
   * A primeira ocorrência de cada sigla, na ordem de compilação, é expandida.
   */
  acronyms?: Acronym[];
  /**
   * Tipo de PDF: 'full' (padrão) usa o template acadêmico; 'draft' gera o
   * "PDF rápido (rascunho)" direto do Markdown, no template simples.
   */
  mode?: CompileMode;
  /** Diretório de trabalho exclusivo deste build (será criado) */
  workDir: string;
  config: CompilerConfig;
}

export type CompileResult =
  | { ok: true; pdfPath: string }
  | {
      ok: false;
      message: string;
      logPath: string | null;
      /** Onde e por que falhou (capítulo, trecho, caractere, erro do LaTeX). */
      details?: CompileErrorDetails | null;
    };

/** Implementado em ./index.ts */
export type CompileProject = (input: CompileInput) => Promise<CompileResult>;
