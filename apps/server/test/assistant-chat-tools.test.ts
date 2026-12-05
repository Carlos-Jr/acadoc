import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BibEntry, ChapterSummary, Project, User } from '@editmytex/shared';

import { createServerToolExecutor, type ServerToolContext } from '../src/assistant/tools/index.js';
import {
  candidateFromCrossref,
  ReferenceSearchError,
  searchReferences,
} from '../src/assistant/tools/references.js';
import { chapterPlainText } from '../src/assistant/plain-text.js';
import { buildDocumentAttachment } from '../src/assistant/document-attachment.js';
import { insertCompileJob, updateCompileJob } from '../src/db/compile-jobs.js';
import {
  createProject,
  createTestContext,
  login,
  type TestContext,
} from './helpers.js';

const ENV_KEYS = [
  'DEEPSEEK_API_KEY',
  'DEEPSEEK_BASE_URL',
  'DEEPSEEK_MODEL',
  'DEEPSEEK_VISION_MODEL',
  'ASSISTANT_RATE_PER_HOUR',
] as const;

const savedEnv = new Map<string, string | undefined>();
let contexts: TestContext[] = [];

afterEach(async () => {
  vi.unstubAllGlobals();
  for (const context of contexts) await context.close();
  contexts = [];
  for (const key of ENV_KEYS) {
    const value = savedEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function saveEnv(): void {
  savedEnv.clear();
  for (const key of ENV_KEYS) savedEnv.set(key, process.env[key]);
}

interface Fixture {
  ctx: TestContext;
  cookie: string;
  user: User;
  project: Project;
  chapters: ChapterSummary[];
  context: ServerToolContext;
}

async function setup(): Promise<Fixture> {
  saveEnv();
  process.env.DEEPSEEK_API_KEY = 'chave-de-teste';
  process.env.DEEPSEEK_BASE_URL = 'https://assistente.test/v1';
  delete process.env.DEEPSEEK_MODEL;
  delete process.env.DEEPSEEK_RATE_PER_HOUR;

  const ctx = await createTestContext();
  contexts.push(ctx);
  const { cookie } = await login(ctx.app);
  const me = await ctx.app.inject({
    method: 'GET',
    url: '/api/auth/me',
    headers: { cookie },
  });
  const user = me.json<{ user: User }>().user;
  const project = await createProject(ctx.app, cookie, {
    title: 'Redes neurais',
    template: 'dissertacao',
  });

  const chaptersResponse = await ctx.app.inject({
    method: 'GET',
    url: `/api/projects/${project.id}/chapters`,
    headers: { cookie },
  });
  const chapters = chaptersResponse.json<{ chapters: ChapterSummary[] }>().chapters;

  return {
    ctx,
    cookie,
    user,
    project,
    chapters,
    context: { db: ctx.db, projectId: project.id, userId: user.id },
  };
}

interface RecordedRequest {
  url: URL;
  headers: Record<string, string>;
}

const CROSSREF_ITEM = {
  DOI: '10.1234/atencao',
  type: 'proceedings-article',
  title: ['Attention is all you need'],
  author: [
    { given: 'Ashish', family: 'Vaswani' },
    { given: 'Noam', family: 'Shazeer' },
  ],
  issued: { 'date-parts': [[2017, 6]] },
  'container-title': ['Advances in Neural Information Processing Systems'],
};

function crossrefSearchResponse(items: unknown[], status = 200): Response {
  return new Response(
    JSON.stringify({ status: 'ok', message: { 'total-results': items.length, items } }),
    { status, headers: { 'content-type': 'application/json' } },
  );
}

function crossrefWorkResponse(): Response {
  return new Response(
    JSON.stringify({
      status: 'ok',
      message: {
        DOI: '10.1038/nature14539',
        type: 'journal-article',
        title: ['Deep learning'],
        author: [
          { given: 'Yann', family: 'LeCun' },
          { given: 'Yoshua', family: 'Bengio' },
        ],
        issued: { 'date-parts': [[2015, 5]] },
        'container-title': ['Nature'],
        volume: '521',
        page: '436-444',
        publisher: 'Springer',
      },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );
}

/** `fetch` falso: roteia Crossref e devolve o que o teste mandar. */
function stubCrossref(options: {
  search?: () => Response;
  work?: () => Response;
} = {}): RecordedRequest[] {
  const requests: RecordedRequest[] = [];
  const mock = async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(String(input));
    const headers = (init?.headers ?? {}) as Record<string, string>;
    requests.push({ url, headers });
    if (url.pathname === '/works') {
      return options.search ? options.search() : crossrefSearchResponse([CROSSREF_ITEM]);
    }
    if (url.pathname.startsWith('/works/')) {
      return options.work ? options.work() : crossrefWorkResponse();
    }
    throw new Error(`Requisição inesperada no teste: ${url.toString()}`);
  };
  vi.stubGlobal('fetch', mock);
  return requests;
}

describe('ferramenta buscar_referencias', () => {
  it('consulta o Crossref e normaliza os candidatos', async () => {
    const fixture = await setup();
    const requests = stubCrossref();
    const executor = createServerToolExecutor();

    const result = await executor.execute(
      'buscar_referencias',
      JSON.stringify({ consulta: 'attention is all you need', limite: 3 }),
      fixture.context,
    );

    expect(result.ok).toBe(true);
    expect(result.summary).toBe('1 referência encontrada para "attention is all you need".');
    expect(result.data).toMatchObject({
      resultados: [
        {
          doi: '10.1234/atencao',
          titulo: 'Attention is all you need',
          autores: ['Ashish Vaswani', 'Noam Shazeer'],
          ano: 2017,
          veiculo: 'Advances in Neural Information Processing Systems',
          tipo: 'inproceedings',
        },
      ],
    });

    expect(requests).toHaveLength(1);
    const url = requests[0]!.url;
    expect(url.origin).toBe('https://api.crossref.org');
    expect(url.searchParams.get('query.bibliographic')).toBe('attention is all you need');
    expect(url.searchParams.get('rows')).toBe('3');
    // Nenhum dado do usuário vai para a API externa.
    expect(url.searchParams.has('mailto')).toBe(false);
  });

  it('devolve ok:false amigável quando a rede falha', async () => {
    const fixture = await setup();
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('fetch failed');
    });
    const executor = createServerToolExecutor();

    const result = await executor.execute(
      'buscar_referencias',
      JSON.stringify({ consulta: 'redes neurais' }),
      fixture.context,
    );

    expect(result.ok).toBe(false);
    expect(result.summary).toContain('Crossref');
  });

  it('devolve ok:false quando o Crossref responde com erro', async () => {
    const fixture = await setup();
    stubCrossref({ search: () => crossrefSearchResponse([], 500) });
    const executor = createServerToolExecutor();

    const result = await executor.execute(
      'buscar_referencias',
      JSON.stringify({ consulta: 'teste' }),
      fixture.context,
    );

    expect(result.ok).toBe(false);
    expect(result.summary).toContain('Crossref');
  });

  it('valida o limite de candidatos', async () => {
    const fixture = await setup();
    const requests = stubCrossref();
    const executor = createServerToolExecutor();

    const result = await executor.execute(
      'buscar_referencias',
      JSON.stringify({ consulta: 'teste', limite: 25 }),
      fixture.context,
    );

    expect(result.ok).toBe(false);
    expect(result.summary).toContain('entre 1 e 10');
    expect(requests).toHaveLength(0);
  });

  it('ignora itens do Crossref sem título', () => {
    expect(candidateFromCrossref({ DOI: '10.1/x', type: 'journal-article' })).toBeNull();
  });
});

describe('função de busca do Crossref', () => {
  it('não vai à rede quando a consulta está vazia', async () => {
    const mock = vi.fn();
    vi.stubGlobal('fetch', mock);
    expect(await searchReferences('   ')).toEqual([]);
    expect(mock).not.toHaveBeenCalled();
  });

  it('aborta a busca no Crossref quando o pedido é cancelado', async () => {
    const controller = new AbortController();
    let fetchSignal: AbortSignal | undefined;
    let notifyFetch: (() => void) | undefined;
    const fetched = new Promise<void>((resolve) => {
      notifyFetch = resolve;
    });

    vi.stubGlobal('fetch', async (_input: string | URL | Request, init?: RequestInit) => {
      fetchSignal = init?.signal ?? undefined;
      const signal = fetchSignal;
      notifyFetch?.();
      return await new Promise<Response>((_resolve, reject) => {
        const abort = (): void => reject(new DOMException('Aborted', 'AbortError'));
        if (signal?.aborted) abort();
        else signal?.addEventListener('abort', abort, { once: true });
      });
    });

    const pending = searchReferences('redes neurais', 3, {
      signal: controller.signal,
      timeoutMs: 5_000,
    });
    await fetched;
    controller.abort();

    await expect(pending).rejects.toBeInstanceOf(ReferenceSearchError);
    expect(fetchSignal?.aborted).toBe(true);
  });

  it('executa a busca normalmente com um signal não cancelado', async () => {
    const requests = stubCrossref();
    const controller = new AbortController();
    const candidates = await searchReferences('attention is all you need', 2, {
      signal: controller.signal,
    });
    expect(candidates).toHaveLength(1);
    expect(requests).toHaveLength(1);
  });
});

describe('ferramenta adicionar_referencia', () => {
  it('salva por DOI e reutiliza a entrada em um segundo pedido', async () => {
    const fixture = await setup();
    stubCrossref();
    const executor = createServerToolExecutor();

    const first = await executor.execute(
      'adicionar_referencia',
      JSON.stringify({ doi: '10.1038/nature14539' }),
      fixture.context,
    );
    expect(first.ok).toBe(true);
    expect(first.summary).toContain('Referência adicionada');

    const second = await executor.execute(
      'adicionar_referencia',
      JSON.stringify({ doi: 'https://doi.org/10.1038/nature14539' }),
      fixture.context,
    );
    expect(second.ok).toBe(true);
    expect(second.summary).toContain('já estava na bibliografia');

    const bib = await fixture.ctx.app.inject({
      method: 'GET',
      url: `/api/projects/${fixture.project.id}/bib`,
      headers: { cookie: fixture.cookie },
    });
    const entries = bib.json<{ entries: BibEntry[] }>().entries;
    expect(entries).toHaveLength(1);
    expect(entries[0]?.key).toBe('lecun2015');
    expect(entries[0]?.fields.doi).toBe('10.1038/nature14539');
  });

  it('devolve mensagem amigável quando o DOI não existe', async () => {
    const fixture = await setup();
    vi.stubGlobal('fetch', async () =>
      new Response('nao encontrado', { status: 404 }),
    );
    const executor = createServerToolExecutor();

    const result = await executor.execute(
      'adicionar_referencia',
      JSON.stringify({ doi: '10.9999/inexistente' }),
      fixture.context,
    );

    expect(result.ok).toBe(false);
    expect(result.summary).toContain('DOI não encontrado');
  });

  it('salva por dados e exige os campos mínimos', async () => {
    const fixture = await setup();
    const executor = createServerToolExecutor();

    const incomplete = await executor.execute(
      'adicionar_referencia',
      JSON.stringify({
        dados: { type: 'book', fields: { title: 'Livro sem autor', year: '2020' } },
      }),
      fixture.context,
    );
    expect(incomplete.ok).toBe(false);
    expect(incomplete.summary).toContain('autor ou a instituição');

    const noYear = await executor.execute(
      'adicionar_referencia',
      JSON.stringify({
        dados: {
          type: 'book',
          fields: { title: 'Livro', author: 'Silva, João' },
        },
      }),
      fixture.context,
    );
    expect(noYear.ok).toBe(false);
    expect(noYear.summary).toContain('ano');

    const created = await executor.execute(
      'adicionar_referencia',
      JSON.stringify({
        dados: {
          type: 'book',
          fields: {
            title: 'Redes neurais: fundamentos',
            author: 'Silva, João',
            year: '2021',
            publisher: 'Editora Exemplo',
          },
        },
      }),
      fixture.context,
    );
    expect(created.ok).toBe(true);
    expect(created.summary).toContain('Silva (2021)');
  });

  it('exige DOI ou dados', async () => {
    const fixture = await setup();
    const executor = createServerToolExecutor();
    const result = await executor.execute('adicionar_referencia', '{}', fixture.context);
    expect(result.ok).toBe(false);
    expect(result.summary).toContain('Informe o DOI');
  });
});

describe('ferramenta listar_referencias', () => {
  it('lista e filtra a bibliografia do projeto', async () => {
    const fixture = await setup();
    await fixture.ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${fixture.project.id}/bib`,
      headers: { cookie: fixture.cookie },
      payload: {
        key: 'vaswani2017',
        type: 'inproceedings',
        fields: {
          title: 'Attention is all you need',
          author: 'Vaswani, Ashish',
          year: '2017',
          doi: '10.1234/atencao',
        },
      },
    });

    const executor = createServerToolExecutor();
    const all = await executor.execute('listar_referencias', '{}', fixture.context);
    expect(all.ok).toBe(true);
    expect(all.summary).toBe('1 referência na bibliografia do projeto.');

    const filtered = await executor.execute(
      'listar_referencias',
      JSON.stringify({ busca: 'VASWANI' }),
      fixture.context,
    );
    // A busca ignora maiúsculas e encontra pelo autor.
    expect(filtered.data).toMatchObject({ referencias: [{ chave: 'vaswani2017' }] });
  });
});

describe('ferramentas de siglas', () => {
  it('adiciona e devolve a sigla existente sem duplicar', async () => {
    const fixture = await setup();
    const executor = createServerToolExecutor();

    const first = await executor.execute(
      'adicionar_sigla',
      JSON.stringify({ sigla: 'LLM', significado: 'Large Language Model' }),
      fixture.context,
    );
    expect(first.ok).toBe(true);
    expect(first.summary).toBe('Sigla adicionada: LLM — Large Language Model');

    const second = await executor.execute(
      'adicionar_sigla',
      JSON.stringify({ sigla: 'llm', significado: 'Outra forma' }),
      fixture.context,
    );
    expect(second.ok).toBe(true);
    expect(second.summary).toBe('A sigla LLM já existia: Large Language Model');

    const list = await executor.execute('listar_siglas', '{}', fixture.context);
    expect(list.data).toMatchObject({ siglas: [{ sigla: 'LLM' }] });
  });

  it('não duplica a sigla criada pela rota REST', async () => {
    const fixture = await setup();
    await fixture.ctx.app.inject({
      method: 'POST',
      url: `/api/projects/${fixture.project.id}/acronyms`,
      headers: { cookie: fixture.cookie },
      payload: { key: 'IA', long: 'Inteligência Artificial' },
    });

    const executor = createServerToolExecutor();
    const result = await executor.execute(
      'adicionar_sigla',
      JSON.stringify({ sigla: 'IA', significado: 'Inteligência Artificial' }),
      fixture.context,
    );

    expect(result.ok).toBe(true);
    expect(result.summary).toContain('já existia');
  });

  it('valida os campos da sigla', async () => {
    const fixture = await setup();
    const executor = createServerToolExecutor();
    const result = await executor.execute(
      'adicionar_sigla',
      JSON.stringify({ sigla: '   ', significado: 'x' }),
      fixture.context,
    );
    expect(result.ok).toBe(false);
    expect(result.summary).toContain('Informe a sigla');
  });
});

describe('ferramentas de capítulos', () => {
  it('lista os capítulos com número de palavras', async () => {
    const fixture = await setup();
    const executor = createServerToolExecutor();
    const result = await executor.execute('listar_capitulos', '{}', fixture.context);

    expect(result.ok).toBe(true);
    const chapters = result.data.capitulos as Array<Record<string, unknown>>;
    expect(chapters).toHaveLength(fixture.chapters.length);
    expect(chapters[0]).toMatchObject({
      id: fixture.chapters[0]!.id,
      titulo: fixture.chapters[0]!.title,
      tipo: 'chapter',
      incluido: true,
    });
    expect(typeof chapters[0]!.palavras).toBe('number');
  });

  it('lê o texto do capítulo e não encontra capítulo de outro projeto', async () => {
    const fixture = await setup();
    const firstChapter = fixture.chapters[0]!;
    await fixture.ctx.app.inject({
      method: 'PATCH',
      url: `/api/projects/${fixture.project.id}/chapters/${firstChapter.id}`,
      headers: { cookie: fixture.cookie },
      payload: {
        content: {
          type: 'doc',
          content: [
            { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Introdução' }] },
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: 'Este trabalho estuda ' },
                { type: 'citation', attrs: { keys: ['vaswani2017'], mode: 'parenthetical' } },
                { type: 'text', text: '.' },
              ],
            },
          ],
        },
      },
    });

    const executor = createServerToolExecutor();
    const reading = await executor.execute(
      'ler_capitulo',
      JSON.stringify({ capituloId: firstChapter.id }),
      fixture.context,
    );
    expect(reading.ok).toBe(true);
    expect(reading.data.texto).toContain('Introdução');
    expect(reading.data.texto).toContain('[citação: vaswani2017]');

    const other = await createProject(fixture.ctx.app, fixture.cookie, { title: 'Outro projeto' });
    const otherChapters = await fixture.ctx.app.inject({
      method: 'GET',
      url: `/api/projects/${other.id}/chapters`,
      headers: { cookie: fixture.cookie },
    });
    const otherChapter = otherChapters.json<{ chapters: ChapterSummary[] }>().chapters[0]!;

    const foreign = await executor.execute(
      'ler_capitulo',
      JSON.stringify({ capituloId: otherChapter.id }),
      fixture.context,
    );
    expect(foreign.ok).toBe(false);
    expect(foreign.summary).toBe('Capítulo não encontrado neste projeto.');
  });
});

describe('executor das ferramentas', () => {
  it('trata JSON quebrado e ferramenta desconhecida sem lançar', async () => {
    const fixture = await setup();
    const executor = createServerToolExecutor();

    const broken = await executor.execute('listar_siglas', '{"sigla":', fixture.context);
    expect(broken.ok).toBe(false);
    expect(broken.summary).toContain('JSON válido');

    const unknown = await executor.execute('apagar_projeto', '{}', fixture.context);
    expect(unknown.ok).toBe(false);
    expect(unknown.summary).toBe('Ferramenta desconhecida.');
  });

  it('expõe as oito ferramentas de servidor com JSON Schema', () => {
    const executor = createServerToolExecutor();
    expect(executor.definitions.map((tool) => tool.function.name).sort()).toEqual([
      'adicionar_referencia',
      'adicionar_sigla',
      'buscar_referencias',
      'ler_capitulo',
      'listar_capitulos',
      'listar_referencias',
      'listar_siglas',
      'ver_erro_compilacao',
    ]);
    for (const tool of executor.definitions) {
      expect(tool.type).toBe('function');
      expect(tool.function.parameters).toMatchObject({ type: 'object' });
    }
  });
});

describe('texto simples do capítulo', () => {
  it('inclui títulos de seção e resume nós especiais', () => {
    const { text } = chapterPlainText({
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Método' }] },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Usamos ' },
            { type: 'mathInline', attrs: { latex: 'x^2' } },
            { type: 'crossRef', attrs: { target: 'fig-arquitetura' } },
          ],
        },
        { type: 'figure', attrs: { caption: 'Arquitetura', label: 'fig-arquitetura' } },
        { type: 'hint', attrs: { text: 'dica que não deve aparecer' } },
      ],
    });

    expect(text).toContain('Método');
    expect(text).toContain('$x^2$');
    expect(text).toContain('[referência cruzada: fig-arquitetura]');
    expect(text).toContain('[Figura: Arquitetura]');
    expect(text).not.toContain('dica que não deve aparecer');
  });

  it('trunca no limite pedido', () => {
    const content = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a'.repeat(500) }] }],
    };
    const { text, truncated } = chapterPlainText(content, 100);
    expect(truncated).toBe(true);
    expect(text.length).toBeLessThanOrEqual(100);
  });
});

describe('ver_erro_compilacao e documento anexado', () => {
  it('informa quando não há compilação e quando a última deu certo', async () => {
    const fixture = await setup();
    const executor = createServerToolExecutor();

    const none = await executor.execute('ver_erro_compilacao', '{}', fixture.context);
    expect(none.ok).toBe(true);
    expect(none.data).toMatchObject({ situacao: 'sem_compilacao' });

    const job = insertCompileJob(fixture.ctx.db, { projectId: fixture.project.id });
    updateCompileJob(fixture.ctx.db, job.id, { status: 'success', finishedAt: new Date().toISOString() });
    const ok = await executor.execute('ver_erro_compilacao', '{}', fixture.context);
    expect(ok.summary).toBe('A última geração do PDF deu certo.');
  });

  it('devolve local, caractere, erro do LaTeX e o final do registro da última falha', async () => {
    const fixture = await setup();
    const dir = await mkdtemp(path.join(tmpdir(), 'editmytex-erro-'));
    const logPath = path.join(dir, 'build.log');
    await writeFile(logPath, `$ pandoc ${dir}/chapters.md\n! LaTeX Error: Unicode character ⁻ (U+207B)\n`, 'utf8');

    const job = insertCompileJob(fixture.ctx.db, { projectId: fixture.project.id });
    updateCompileJob(fixture.ctx.db, job.id, {
      status: 'error',
      message: 'O caractere "⁻" não pôde ser representado no PDF no capítulo "Introdução".',
      logPath,
      finishedAt: new Date().toISOString(),
      details: {
        location: {
          area: 'chapter',
          chapter: 'Introdução',
          chapterId: fixture.chapters[0]!.id,
          section: null,
          excerpt: '…1,0 min⁻¹…',
          search: '⁻',
        },
        character: { char: '⁻', codePoint: 'U+207B', name: 'sinal de menos sobrescrito', invisible: false },
        occurrences: [],
        latexError: '! LaTeX Error: Unicode character ⁻ (U+207B)',
      },
    });

    const executor = createServerToolExecutor();
    const result = await executor.execute('ver_erro_compilacao', '{}', fixture.context);
    expect(result.ok).toBe(true);
    expect(result.summary).toBe('Última geração do PDF falhou no capítulo "Introdução".');
    expect(result.data).toMatchObject({
      situacao: 'erro',
      local: { capitulo: 'Introdução', capituloId: fixture.chapters[0]!.id, trecho: '…1,0 min⁻¹…' },
      caractere: { caractere: '⁻', codigo: 'U+207B' },
      erroLatex: '! LaTeX Error: Unicode character ⁻ (U+207B)',
    });
    expect(String(result.data.registro)).toContain('$ pandoc chapters.md');
    expect(String(result.data.registro)).not.toContain(dir);

    // O anexo do chat pode levar o documento inteiro e o mesmo erro.
    const attachment = await buildDocumentAttachment(fixture.ctx.db, fixture.project.id, {
      scope: { kind: 'document' },
      compileError: true,
    });
    expect(attachment.compileError?.situacao).toBe('erro');
    expect(attachment.description).toBe('o documento inteiro');
    expect(attachment.document).toContain(`(id: ${fixture.chapters[0]!.id}; entra no PDF)`);
    expect(attachment.omitted).toEqual([]);

    // Só o erro, sem texto.
    const onlyError = await buildDocumentAttachment(fixture.ctx.db, fixture.project.id, {
      compileError: true,
    });
    expect(onlyError).toMatchObject({ description: null, document: '', compileErrorRequested: true });
    expect(onlyError.compileError?.mensagem).toContain('não pôde ser representado');

    await rm(dir, { recursive: true, force: true });
  });

  it('com pouco espaço, prioriza o capítulo do erro e lista os que ficaram de fora', async () => {
    const fixture = await setup();
    const [first, second] = fixture.chapters;
    expect(second).toBeDefined();
    const job = insertCompileJob(fixture.ctx.db, { projectId: fixture.project.id });
    updateCompileJob(fixture.ctx.db, job.id, {
      status: 'error',
      message: 'Falhou.',
      finishedAt: new Date().toISOString(),
      details: {
        location: {
          area: 'chapter',
          chapter: second!.title,
          chapterId: second!.id,
          section: null,
          excerpt: 'x',
          search: null,
        },
        character: null,
        occurrences: [],
        latexError: null,
      },
    });

    const attachment = await buildDocumentAttachment(fixture.ctx.db, fixture.project.id, {
      scope: { kind: 'document' },
      compileError: true,
      limit: 200,
    });
    expect(attachment.document).toContain(`"${second!.title}"`);
    expect(attachment.document).not.toContain(`"${first!.title}" (id:`);
    expect(attachment.omitted).toContain(first!.title);
  });
});

describe('anexo de um capítulo ou de uma seção', () => {
  const CONTENT = {
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Abertura do capítulo.' }] },
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Materiais' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Texto de materiais.' }] },
      { type: 'heading', attrs: { level: 3 }, content: [{ type: 'text', text: 'Membranas' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Taxa de 1,0 min⁻¹.' }] },
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Métodos' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Texto dos métodos.' }] },
    ],
  };

  async function withContent() {
    const fixture = await setup();
    const chapter = fixture.chapters[0]!;
    const response = await fixture.ctx.app.inject({
      method: 'PATCH',
      url: `/api/projects/${fixture.project.id}/chapters/${chapter.id}`,
      headers: { cookie: fixture.cookie },
      payload: { content: CONTENT },
    });
    expect(response.statusCode).toBe(200);
    return { fixture, chapter };
  }

  it('anexa só a subseção escolhida', async () => {
    const { fixture, chapter } = await withContent();
    const attachment = await buildDocumentAttachment(fixture.ctx.db, fixture.project.id, {
      scope: { kind: 'section', chapterId: chapter.id, index: 1, title: 'Membranas' },
    });
    expect(attachment.description).toBe(`a seção "Membranas" do capítulo "${chapter.title}"`);
    expect(attachment.document).toContain('Taxa de 1,0 min⁻¹.');
    expect(attachment.document).not.toContain('Texto de materiais.');
    expect(attachment.document).not.toContain('Texto dos métodos.');
    expect(attachment.compileErrorRequested).toBe(false);
    expect(attachment.compileError).toBeNull();
  });

  it('a seção leva as subseções; o capítulo leva tudo', async () => {
    const { fixture, chapter } = await withContent();
    const section = await buildDocumentAttachment(fixture.ctx.db, fixture.project.id, {
      scope: { kind: 'section', chapterId: chapter.id, index: 0, title: 'Materiais' },
    });
    expect(section.document).toContain('Texto de materiais.');
    expect(section.document).toContain('Taxa de 1,0 min⁻¹.');
    expect(section.document).not.toContain('Texto dos métodos.');

    const whole = await buildDocumentAttachment(fixture.ctx.db, fixture.project.id, {
      scope: { kind: 'chapter', chapterId: chapter.id },
    });
    expect(whole.description).toBe(`o capítulo "${chapter.title}"`);
    expect(whole.document).toContain('Abertura do capítulo.');
    expect(whole.document).toContain('Texto dos métodos.');
  });

  it('recusa seção ou capítulo que não existe mais', async () => {
    const { fixture, chapter } = await withContent();
    await expect(
      buildDocumentAttachment(fixture.ctx.db, fixture.project.id, {
        scope: { kind: 'section', chapterId: chapter.id, index: 7, title: 'Seção apagada' },
      }),
    ).rejects.toThrow('A seção anexada não existe mais');
    await expect(
      buildDocumentAttachment(fixture.ctx.db, fixture.project.id, {
        scope: { kind: 'chapter', chapterId: 'outro-projeto' },
      }),
    ).rejects.toThrow('O capítulo anexado não foi encontrado.');
  });
});
