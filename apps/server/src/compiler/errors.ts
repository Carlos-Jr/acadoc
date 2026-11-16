import { decodeLatexText } from '@acadoc/shared';

const ENGINE_NOT_FOUND =
  'O motor de PDF não foi encontrado. Verifique a instalação do pdflatex, do XeLaTeX ou do Tectonic.';

export interface FriendlyErrorInput {
  /** Saída combinada (stdout + stderr) da ferramenta que falhou. */
  log: string;
  timedOut: boolean;
  /** `true` quando o executável não pôde ser iniciado. */
  spawnFailed: boolean;
  /** Ferramenta que falhou ao iniciar. */
  tool?: 'pandoc' | 'engine';
  /** Etapa que falhou. */
  stage?: 'tex' | 'pdf';
  /** `.tex` intermediário, quando existir. */
  tex?: string;
}

/** Traduz a falha do Pandoc/LaTeX em uma mensagem curta para o usuário. */
export function friendlyCompileError(input: FriendlyErrorInput): string {
  if (input.timedOut) {
    return 'A geração do PDF demorou demais e foi interrompida. Tente novamente.';
  }

  if (input.spawnFailed) {
    return input.tool === 'engine'
      ? ENGINE_NOT_FOUND
      : 'O Pandoc não foi encontrado. Verifique a instalação do Pandoc.';
  }

  const log = withoutEngineWarnings(input.log);
  const lower = log.toLowerCase();
  const chapter = chapterFromLog(input.tex, log);
  const suffix = chapter ? ` no capítulo "${chapter}"` : '';

  if (!/pdf-engine/.test(lower)
    && /(imagem|image|\.png|\.jpe?g|\.gif|\.pdf|\.eps|images\/)/.test(lower)
    && /(not found|não encontrad|no such file|cannot find|can't find|could not fetch|cannot fetch|does not exist)/.test(lower)) {
    return `Imagem não encontrada${suffix}. Verifique se todas as figuras do documento ainda estão disponíveis.`;
  }

  if (/(xelatex|tectonic|lualatex|pdflatex).*(not found|não encontrad)|(not found|não encontrad).*(xelatex|tectonic|lualatex|pdflatex)/.test(lower)) {
    return ENGINE_NOT_FOUND;
  }

  if (/--pdf-engine|pdf engine/.test(lower) && /(must be one of|unknown|not found|does not exist|inválid)/.test(lower)) {
    return ENGINE_NOT_FOUND;
  }

  if (/font.*not found|fontspec error|the font .* cannot be found/.test(lower)) {
    return 'Uma fonte necessária para gerar o PDF não foi encontrada. Verifique a instalação das fontes do sistema.';
  }

  // Caractere sem representação na codificação usada pelo motor.
  if (/unicode character|not set up for use with latex|u\+[0-9a-f]{4}/.test(lower)) {
    return `O texto contém um caractere que não pôde ser representado no PDF${suffix}. Substitua-o por um caractere comum e tente novamente.`;
  }

  if (/(file|package|class).*(not found|não encontrad)|can't find file|cannot find file|\.sty' not found|\.cls' not found/.test(lower)) {
    return 'Um recurso necessário para gerar o PDF (pacote LaTeX) não foi encontrado. Verifique a instalação do TeX Live.';
  }

  if (input.stage === 'pdf' && /createprocess|posix_spawn|does not exist|no such file|cannot execute|could not execute/.test(lower)) {
    return ENGINE_NOT_FOUND;
  }

  if (/undefined control sequence|command .* undefined|missing \$ inserted|runaway argument|extra \}|paragraph ended before|misplaced alignment|double superscript|double subscript/.test(lower)) {
    const equation = /equation|math|missing \$|\\label|\\begin\{equation\}/.test(lower)
      || isNearEquation(input.tex, log);

    if (equation) {
      return `Uma equação contém um comando inválido${suffix}. Revise a equação e tente novamente.`;
    }

    return `O texto contém um comando que não pôde ser interpretado${suffix}. Revise o conteúdo e tente novamente.`;
  }

  if (/latex error|package .* error|emergency stop|fatal error/.test(lower)) {
    return `Não foi possível gerar o PDF${suffix}. Verifique o conteúdo do documento.`;
  }

  return 'Não foi possível gerar o PDF. O registro completo da compilação foi salvo para consulta.';
}

/**
 * Remove avisos do motor que não são erros de compilação.
 *
 * O fvextra (quebra de linhas dos blocos de código) carrega o `lineno.sty`,
 * que o XeTeX lê com um byte fora do UTF-8 e avisa a cada compilação
 * ("Invalid UTF-8 byte or sequence"). O aviso não altera o PDF e não pode ser
 * confundido com um caractere que o texto não conseguiu representar.
 */
function withoutEngineWarnings(log: string): string {
  if (!log.includes('Invalid UTF-8 byte')) return log;
  return log
    .split('\n')
    .filter((line) => !/\.sty:\d+: Invalid UTF-8 byte or sequence/.test(line))
    .join('\n');
}

function isNearEquation(tex: string | undefined, log: string): boolean {
  if (!tex) return false;

  const line = errorLine(log);
  if (line === null) return false;

  const lines = tex.split('\n');
  const start = Math.max(0, line - 5);
  const end = Math.min(lines.length, line + 4);
  const context = lines.slice(start, end).join('\n');

  return /\\begin\{(?:equation|align|gather|multline)\*?\}|\\\[|\\\(/.test(context);
}

function chapterFromLog(tex: string | undefined, log: string): string | null {
  if (!tex) return null;

  const line = errorLine(log);
  if (line === null) return null;

  const lines = tex.split('\n');
  const limit = Math.min(lines.length, Math.max(0, line));

  for (let index = limit - 1; index >= 0; index -= 1) {
    const match = /\\(?:chapter|section)\*?\{([^}]*)\}/.exec(lines[index] ?? '');
    if (match) return plainLatex(match[1] ?? '');
  }

  return null;
}

function errorLine(log: string): number | null {
  const patterns = [
    /\b[\w.-]+\.tex:(\d+):/,
    /on input line (\d+)/,
    /l\.(\d+)/,
  ];

  for (const pattern of patterns) {
    const match = pattern.exec(log);
    if (match) {
      const value = Number(match[1]);
      if (Number.isFinite(value)) return value;
    }
  }

  return null;
}

function plainLatex(text: string): string {
  return decodeLatexText(text).replace(/\s+/g, ' ').trim();
}
