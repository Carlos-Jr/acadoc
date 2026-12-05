import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  t,
  collectLabels,
  DOCUMENT_TERMS,
  docToMarkdown,
  escapeMarkdownText,
  toBibtex,
  type Chapter,
  type Project,
} from '@editmytex/shared';
import { bibToCslJson } from './bibliography.js';
import { buildDocumentMarkdown, documentNumbering } from './chapters.js';
import { metadataToYaml, type BuildMetadata } from './metadata.js';
import { prepareImages } from './images.js';
import { exists, runProcess } from './process.js';
import { createZip, type ZipEntry } from './zip.js';
import type { CompileInput } from './types.js';
import { CSL_FILES } from './csl.js';

export type ExportResult =
  | { ok: true; filePath: string; filename: string }
  | { ok: false; message: string };

/**
 * Exporta o projeto em .docx via Pandoc (com citeproc e as imagens embutidas).
 * O chamador (rota de exportação) envia o arquivo indicado em `filePath`.
 */
export async function exportDocx(input: CompileInput): Promise<ExportResult> {
  const { project, chapters, bib, config } = input;
  const workDir = path.resolve(input.workDir);

  try {
    await mkdir(workDir, { recursive: true });
  } catch {
    return { ok: false, message: t('Não foi possível preparar o diretório de exportação. Tente novamente.') };
  }

  const prepared = await prepareImages(input.images, workDir);
  if (!prepared.ok) return { ok: false, message: prepared.message };

  const language = project.settings.language ?? 'pt-BR';
  const cslLocale = language === 'en' ? 'en-US' : 'pt-BR';
  const isArticle = project.settings.template === 'artigo';

  const document = buildDocumentMarkdown(chapters, prepared.images, {
    citationStyle: project.settings.citationStyle,
    bib,
    acronyms: input.acronyms ?? [],
    language,
    bibliography: false,
    // A exportação em Markdown não usa os ambientes LaTeX de apêndice/anexo.
    article: true,
    target: 'markdown',
  });

  const sourcePath = path.join(workDir, 'document.md');
  const bibPath = path.join(workDir, 'refs.json');
  const metadataPath = path.join(workDir, 'export-metadata.yaml');
  const docxPath = path.join(workDir, 'document.docx');
  const fileName = `${safeFilename(project.settings.info.title || project.title || 'documento')}.docx`;

  const metadata: BuildMetadata = {
    title: project.settings.info.title.trim() || project.title.trim(),
    subtitle: project.settings.info.subtitle.trim(),
    author: project.settings.info.authors.filter((author) => author.trim().length > 0),
    date: project.settings.info.year.trim(),
    lang: cslLocale,
  };
  if (project.settings.elements.bibliography) {
    metadata['reference-section-title'] = DOCUMENT_TERMS[language].references;
  }

  await Promise.all([
    writeFile(sourcePath, document.markdown, 'utf8'),
    writeFile(bibPath, bibToCslJson(bib, project.settings.citationStyle), 'utf8'),
    writeFile(metadataPath, metadataToYaml(metadata), 'utf8'),
  ]);

  const args = [
    sourcePath,
    '--to', 'docx',
    '--output', docxPath,
    '--metadata-file', metadataPath,
    '--metadata', `lang=${cslLocale}`,
    '--citeproc',
    '--bibliography', bibPath,
    '--resource-path', `${workDir}${path.delimiter}${path.join(workDir, 'images')}`,
  ];

  const cslPath = path.join(config.templatesDir, 'csl', CSL_FILES[project.settings.citationStyle] ?? CSL_FILES.abnt);
  if (await exists(cslPath)) args.push('--csl', cslPath);
  if (!project.settings.elements.bibliography) {
    args.push('--metadata', 'suppress-bibliography=true');
  }

  const outcome = await runProcess(config.pandocBin, args, {
    cwd: workDir,
    timeoutMs: config.timeoutMs,
    env: { ...process.env, EDITMYTEX_TWO_COLUMN: '0' },
  });

  if (!outcome.ok) {
    if (outcome.spawnFailed) {
      return { ok: false, message: t('O Pandoc não foi encontrado. Verifique a instalação do Pandoc.') };
    }
    if (outcome.timedOut) {
      return { ok: false, message: t('A exportação demorou demais e foi interrompida. Tente novamente.') };
    }
    return { ok: false, message: t('Não foi possível gerar o arquivo .docx. Tente novamente.') };
  }

  if (!(await exists(docxPath))) {
    return { ok: false, message: t('O arquivo .docx não foi gerado. Tente novamente.') };
  }

  return { ok: true, filePath: docxPath, filename: fileName };
}

/**
 * Exporta o projeto em um único arquivo Markdown ("<título>.md").
 *
 * O documento é montado com o mesmo conversor da exportação (referências
 * cruzadas com o número do editor, imagens em `images/`, equações em `$…$`) e
 * passa pelo Pandoc com `--citeproc`: as citações saem já formatadas pelo
 * estilo do projeto, sem a sintaxe `@chave`, e a lista de referências vai ao
 * fim. Nenhum comando LaTeX (`\ref`, `\label`, `\appendix`) sobrevive.
 */
export async function exportMarkdown(input: CompileInput): Promise<ExportResult> {
  const { project, chapters, bib, config } = input;
  const workDir = path.resolve(input.workDir);

  try {
    await mkdir(workDir, { recursive: true });
  } catch {
    return { ok: false, message: t('Não foi possível preparar o diretório de exportação. Tente novamente.') };
  }

  const prepared = await prepareImages(input.images, workDir);
  if (!prepared.ok) return { ok: false, message: prepared.message };

  const language = project.settings.language ?? 'pt-BR';
  const cslLocale = language === 'en' ? 'en-US' : 'pt-BR';
  const title = project.settings.info.title.trim() || project.title.trim() || 'Documento';

  const document = buildDocumentMarkdown(chapters, prepared.images, {
    citationStyle: project.settings.citationStyle,
    bib,
    acronyms: input.acronyms ?? [],
    language,
    bibliography: false,
    article: true,
    // O arquivo .md não pode carregar comandos de estrutura do LaTeX.
    latexBlocks: false,
    target: 'markdown',
  });

  const sourcePath = path.join(workDir, 'document.md');
  const bibPath = path.join(workDir, 'refs.json');
  const metadataPath = path.join(workDir, 'export-metadata.yaml');
  const markdownPath = path.join(workDir, 'documento.md');

  const metadata: BuildMetadata = {
    lang: cslLocale,
    // O citeproc anexa a lista de referências ao fim com este título.
    'reference-section-title': DOCUMENT_TERMS[language].references,
  };

  await Promise.all([
    writeFile(
      sourcePath,
      `# ${escapeMarkdownText(title)}\n\n${document.markdown}`,
      'utf8',
    ),
    writeFile(bibPath, bibToCslJson(bib, project.settings.citationStyle), 'utf8'),
    writeFile(metadataPath, metadataToYaml(metadata), 'utf8'),
  ]);

  const args = [
    sourcePath,
    '--from', 'markdown',
    '--to', 'markdown',
    '--wrap=none',
    '--output', markdownPath,
    '--metadata-file', metadataPath,
    '--metadata', `lang=${cslLocale}`,
    '--citeproc',
    '--bibliography', bibPath,
    '--resource-path', `${workDir}${path.delimiter}${path.join(workDir, 'images')}`,
  ];

  const cslPath = path.join(config.templatesDir, 'csl', CSL_FILES[project.settings.citationStyle] ?? CSL_FILES.abnt);
  if (await exists(cslPath)) args.push('--csl', cslPath);

  const outcome = await runProcess(config.pandocBin, args, {
    cwd: workDir,
    timeoutMs: config.timeoutMs,
    env: { ...process.env, EDITMYTEX_TWO_COLUMN: '0' },
  });

  if (!outcome.ok) {
    if (outcome.spawnFailed) {
      return { ok: false, message: t('O Pandoc não foi encontrado. Verifique a instalação do Pandoc.') };
    }
    if (outcome.timedOut) {
      return { ok: false, message: t('A exportação demorou demais e foi interrompida. Tente novamente.') };
    }
    return { ok: false, message: t('Não foi possível gerar o arquivo .md. Tente novamente.') };
  }

  if (!(await exists(markdownPath))) {
    return { ok: false, message: t('O arquivo .md não foi gerado. Tente novamente.') };
  }

  // O citeproc deixa marcações do Pandoc na lista de referências.
  const markdown = await readFile(markdownPath, 'utf8');
  await writeFile(markdownPath, cleanReferencesSection(markdown), 'utf8');

  return { ok: true, filePath: markdownPath, filename: `${safeFilename(title)}.md` };
}

/**
 * Limpa a lista de referências que o citeproc anexa ao fim do .md: tira os
 * atributos do título (`{#bibliography .unnumbered}`) e as cercas `:::` das
 * divisões do Pandoc, que não fazem sentido para quem lê o arquivo. O texto de
 * cada referência fica separado por uma linha em branco.
 */
export function cleanReferencesSection(markdown: string): string {
  const heading = /^(#{1,6} .*?)[ \t]*\{#bibliography(?:[ \t]+[^}\n]*)?\}[ \t]*$/m;
  const match = heading.exec(markdown);
  if (!match) return markdown;
  const before = markdown.slice(0, match.index);
  const after = markdown.slice(match.index + match[0].length);
  const references = after
    .split('\n')
    .map((line) => (/^:{3,}(?:[ \t]*\{[^}\n]*\})?[ \t]*$/.test(line) ? '' : line))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\s+$/, '\n');
  return `${before}${match[1]}${references}`;
}

/**
 * Exporta o projeto em .zip: capítulos em Markdown, refs.bib, metadata.yaml e
 * images/. As imagens são as mesmas preparadas para o PDF (nomes seguros).
 */
export async function exportZip(input: CompileInput): Promise<ExportResult> {
  const { project, chapters, bib } = input;
  const workDir = path.resolve(input.workDir);

  try {
    await mkdir(workDir, { recursive: true });
  } catch {
    return { ok: false, message: t('Não foi possível preparar o diretório de exportação. Tente novamente.') };
  }

  const prepared = await prepareImages(input.images, workDir);
  if (!prepared.ok) return { ok: false, message: prepared.message };

  const language = project.settings.language ?? 'pt-BR';
  const ordered = orderChapters(chapters);
  const labelKinds = collectLabels(chapters.map((chapter) => chapter.content));
  const numbering = documentNumbering(ordered);
  const acronymState = { seen: new Set<string>() };

  const entries: ZipEntry[] = [];
  let index = 0;

  for (const chapter of ordered) {
    index += 1;
    const body = docToMarkdown(chapter.content, {
      images: prepared.images,
      labelKinds,
      numbering,
      acronyms: input.acronyms ?? [],
      acronymState,
      language,
      target: 'markdown',
    });
    const withTitle = ensureTitle(chapter, body);
    const filename = `${String(index).padStart(2, '0')}-${safeFilename(chapter.title || 'capitulo')}.md`;
    const frontmatter = [
      '---',
      `title: ${JSON.stringify(chapter.title)}`,
      `kind: ${chapter.kind}`,
      '---',
      '',
    ].join('\n');
    entries.push({ name: `chapters/${filename}`, data: `${frontmatter}${withTitle}\n` });
  }

  entries.push({ name: 'refs.bib', data: toBibtex(bib) });
  entries.push({ name: 'metadata.yaml', data: metadataToYaml(exportMetadata(project)) });

  for (const image of prepared.images) {
    const source = path.join(workDir, 'images', image.filename);
    try {
      entries.push({ name: `images/${image.filename}`, data: await readFile(source) });
    } catch {
      return {
        ok: false,
        message: t('Não foi possível incluir a imagem "{filename}" no arquivo .zip.', { filename: image.filename }),
      };
    }
  }

  const zipPath = path.join(workDir, 'document.zip');
  const fileName = `${safeFilename(project.settings.info.title || project.title || 'documento')}.zip`;
  await writeFile(zipPath, createZip(entries));

  return { ok: true, filePath: zipPath, filename: fileName };
}

// ---------------------------------------------------------------------------
// Auxiliares
// ---------------------------------------------------------------------------

function orderChapters(chapters: Chapter[]): Chapter[] {
  return [
    ...chapters.filter((chapter) => chapter.kind === 'chapter'),
    ...chapters.filter((chapter) => chapter.kind === 'appendix'),
    ...chapters.filter((chapter) => chapter.kind === 'annex'),
  ];
}

function ensureTitle(chapter: Chapter, body: string): string {
  const hasHeading = (chapter.content.content ?? []).some((node) => {
    if (node.type !== 'heading') return false;
    const level = typeof node.attrs?.level === 'number' ? node.attrs.level : Number(node.attrs?.level);
    return level === 1;
  });
  if (hasHeading) return body;

  const title = chapter.title.replace(/\s+/g, ' ').trim() || 'Capítulo';
  return body ? `# ${title}\n\n${body}` : `# ${title}`;
}

/** Metadados neutros para o ZIP (sem escapes de LaTeX). */
function exportMetadata(project: Project): BuildMetadata {
  const settings = project.settings;
  const info = settings.info;
  const language = settings.language ?? 'pt-BR';
  const terms = DOCUMENT_TERMS[language];
  const primaryAbstract = language === 'en' ? info.abstractEn : info.abstractPt;
  const primaryKeywords = language === 'en' ? info.keywordsEn : info.keywordsPt;

  return {
    title: info.title.trim() || project.title.trim(),
    subtitle: info.subtitle.trim(),
    author: info.authors.filter((author) => author.trim().length > 0),
    date: info.year.trim(),
    lang: language === 'en' ? 'en-US' : 'pt-BR',
    template: settings.template,
    articleLayout: settings.articleLayout,
    citationStyle: settings.citationStyle,
    institution: info.institution.trim(),
    faculty: info.faculty.trim(),
    program: info.program.trim(),
    advisor: info.advisor.trim(),
    coAdvisor: info.coAdvisor.trim(),
    abstract: primaryAbstract,
    keywords: primaryKeywords,
    references: terms.references,
  };
}

function safeFilename(text: string): string {
  const slug = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  return slug || 'documento';
}
