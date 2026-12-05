import { describe, expect, it, vi } from 'vitest';
import type { ChapterSummary } from '@editmytex/shared';
import type { Command, CommandContext } from '../src/commands/types';
import { EMPTY_COMMAND_CONTEXT } from '../src/commands/registry';
import { createAppCommands, downloadProjectExport } from '../src/app/commands/appCommands';
import { createGotoCommands } from '../src/app/commands/gotoCommands';
import { createTextCommands } from '../src/app/commands/textCommands';

function context(overrides: Partial<CommandContext> = {}): CommandContext {
  return { ...EMPTY_COMMAND_CONTEXT, projectId: 'p1', chapterId: 'c1', role: 'owner', ...overrides };
}

function command(commands: Command[], id: string): Command {
  const found = commands.find((item) => item.id === id);
  if (!found) throw new Error(`Comando ${id} não existe.`);
  return found;
}

function captureEvent(name: string): () => CustomEvent | null {
  let received: CustomEvent | null = null;
  const listener = (event: Event) => {
    received = event as CustomEvent;
  };
  window.addEventListener(name, listener);
  return () => {
    window.removeEventListener(name, listener);
    return received;
  };
}

describe('comandos de aplicação', () => {
  const commands = createAppCommands();

  it('descreve cada comando com nome, descrição e palavras-chave', () => {
    for (const item of commands) {
      expect(item.title.length).toBeGreaterThan(2);
      expect(item.description?.length ?? 0).toBeGreaterThan(8);
      expect((item.keywords ?? []).length).toBeGreaterThan(0);
      expect(item.icon).toBeTruthy();
    }
  });

  it('cobre os grupos Documento, Projeto, Exibir e Conta', () => {
    const groups = new Set(commands.map((item) => item.group));
    expect(groups).toContain('Documento');
    expect(groups).toContain('Projeto');
    expect(groups).toContain('Exibir');
    expect(groups).toContain('Conta');
  });

  it('oferece Gerar PDF, verificação, histórico e exportações no grupo Documento', () => {
    const documento = commands.filter((item) => item.group === 'Documento').map((item) => item.id);
    expect(documento).toContain('doc.generate-pdf');
    expect(documento).toContain('doc.generate-pdf-draft');
    expect(documento).toContain('doc.verify');
    expect(documento).toContain('doc.history');
    expect(documento).toContain('doc.save-point');
    expect(documento).toContain('doc.export-docx');
    expect(documento).toContain('doc.export-md');
    expect(documento).toContain('doc.export-zip');
    expect(documento.filter((id) => id.startsWith('doc.settings.'))).toHaveLength(7);
    expect(documento).toContain('doc.settings.rodape');

    // Nomes exatos usados pela paleta para o rascunho e o Markdown.
    expect(command(commands, 'doc.generate-pdf-draft').title).toBe(
      'Gerar PDF rápido (rascunho)',
    );
    expect(command(commands, 'doc.export-md').title).toBe('Exportar Markdown');
  });

  it('dispara os eventos existentes em vez de reimplementar as ações', () => {
    const stopGenerate = captureEvent('editmytex:generate-pdf');
    command(commands, 'doc.generate-pdf').run(context());
    expect(stopGenerate()).toBeTruthy();

    const stopDraft = captureEvent('editmytex:generate-pdf');
    command(commands, 'doc.generate-pdf-draft').run(context());
    expect((stopDraft()?.detail as { mode?: string } | undefined)?.mode).toBe('draft');

    const stopSettings = captureEvent('editmytex:open-settings');
    command(commands, 'doc.settings.informacoes').run(context());
    expect(stopSettings()?.detail).toEqual({ tab: 'informacoes' });

    const stopFooter = captureEvent('editmytex:open-settings');
    command(commands, 'doc.settings.rodape').run(context());
    expect(stopFooter()?.detail).toEqual({ tab: 'rodape' });

    const stopHistory = captureEvent('editmytex:open-history');
    command(commands, 'doc.history').run(context());
    expect(stopHistory()).toBeTruthy();

    const stopPoint = captureEvent('editmytex:save-point');
    command(commands, 'doc.save-point').run(context());
    expect(stopPoint()).toBeTruthy();

    const stopShare = captureEvent('editmytex:open-share');
    command(commands, 'project.share').run(context());
    expect(stopShare()).toBeTruthy();
  });

  it('esconde Compartilhar de quem não é dono do projeto', () => {
    expect(command(commands, 'project.share').isAvailable?.(context({ role: 'editor' }))).toBe(false);
    expect(command(commands, 'project.share').isAvailable?.(context({ role: 'owner' }))).toBe(true);
  });

  it('só oferece Administração para administradores', () => {
    const comum = createAppCommands({ isAdmin: false }).map((item) => item.id);
    const admin = createAppCommands({ isAdmin: true }).map((item) => item.id);
    expect(comum).not.toContain('account.admin');
    expect(admin).toContain('account.admin');
  });

  it('oferece abrir na seleção, continuar escrevendo e sugerir legenda', () => {
    const comAssistente = createAppCommands({ assistantEnabled: true });
    const assistente = comAssistente
      .filter((item) => item.group === 'Assistente')
      .map((item) => item.title);
    expect(assistente).toEqual([
      'Abrir Assistente na seleção',
      'Continuar escrevendo',
      'Sugerir legenda da figura',
    ]);
  });

  it('exige seleção para o Assistente na seleção', () => {
    const comAssistente = createAppCommands({ assistantEnabled: true });
    const selecao = command(comAssistente, 'assistant.selection');
    expect(selecao.isAvailable?.(context({ hasSelection: false, editor: {} as never }))).toBe(false);
    expect(selecao.isAvailable?.(context({ hasSelection: true, editor: {} as never }))).toBe(true);
    // Sem o Assistente habilitado, nada aparece.
    expect(
      command(commands, 'assistant.selection').isAvailable?.(
        context({ hasSelection: true, editor: {} as never }),
      ),
    ).toBe(false);
  });

  it('monta o endereço de exportação do projeto', () => {
    const clicks: string[] = [];
    const original = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function click(this: HTMLAnchorElement) {
      clicks.push(this.getAttribute('href') ?? '');
    };
    try {
      downloadProjectExport('p1', 'docx');
      downloadProjectExport('p1', 'md');
      downloadProjectExport('p1', 'zip');
    } finally {
      HTMLAnchorElement.prototype.click = original;
    }
    expect(clicks).toEqual([
      '/api/projects/p1/export?format=docx',
      '/api/projects/p1/export?format=md',
      '/api/projects/p1/export?format=zip',
    ]);
  });
});

describe('comandos "Ir para"', () => {
  const chapters = [
    { id: 'c1', title: 'Introdução', kind: 'chapter', included: true, position: 0 },
    { id: 'c2', title: 'Método', kind: 'chapter', included: true, position: 1 },
    { id: 'c3', title: 'Questionário', kind: 'appendix', included: true, position: 2 },
  ] as ChapterSummary[];

  const commands = createGotoCommands({
    chapters,
    sections: [
      {
        kind: 'section',
        label: 'sec-problema',
        number: 1,
        numberText: '1.1',
        title: 'Problema de pesquisa',
        chapterId: 'c1',
        chapterTitle: 'Introdução',
      },
    ],
    figures: [
      {
        kind: 'figure',
        label: 'fig-arquitetura',
        number: 2,
        caption: 'Arquitetura geral',
        chapterId: 'c2',
        chapterTitle: 'Método',
      },
    ],
    tables: [],
    equations: [
      { kind: 'equation', label: 'eq-erro', number: 1, chapterId: 'c2', chapterTitle: 'Método' },
    ],
    bibliography: [
      {
        id: 'b1',
        projectId: 'p1',
        key: 'silva2024',
        type: 'article',
        attachment: null,
        createdAt: '2024-01-01T00:00:00.000Z',
        fields: { author: 'Silva, A.', year: '2024', title: 'Um estudo' },
      },
    ],
  });

  it('lista capítulos com a numeração do PDF e apêndices com letra', () => {
    const titles = commands
      .filter((item) => item.id.startsWith('goto.chapter.'))
      .map((item) => item.title);
    expect(titles).toEqual([
      'Capítulo 1: Introdução',
      'Capítulo 2: Método',
      'Apêndice A: Questionário',
    ]);
  });

  it('numera seções, figuras e equações com a legenda como contexto', () => {
    expect(commands.map((item) => item.title)).toContain('1.1 Problema de pesquisa');
    expect(commands.map((item) => item.title)).toContain('Figura 2 — Arquitetura geral');
    expect(commands.map((item) => item.title)).toContain('Equação (1)');
  });

  it('inclui cada referência bibliográfica', () => {
    const referencia = commands.find((item) => item.id === 'goto.reference.b1');
    expect(referencia?.title).toContain('Silva');
    const listener = vi.fn();
    window.addEventListener('editmytex:open-reader', listener);
    referencia?.run(context());
    window.removeEventListener('editmytex:open-reader', listener);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('navega até o capítulo e até o elemento pela label', () => {
    const navigate = vi.fn();
    window.addEventListener('editmytex:navigate', navigate);

    command(commands, 'goto.chapter.c2').run(context());
    command(commands, 'goto.section.sec-problema').run(context());

    window.removeEventListener('editmytex:navigate', navigate);
    expect(navigate).toHaveBeenCalledTimes(2);
    const second = navigate.mock.calls[1]?.[0] as CustomEvent<{ chapterId: string; target: string }>;
    expect(second.detail).toEqual({ chapterId: 'c1', target: 'sec-problema' });
  });
});

describe('comandos de texto que saíram da barra', () => {
  it('mantém sobrescrito, subscrito e localizar na paleta', () => {
    const ids = createTextCommands().map((item) => item.id);
    expect(ids).toEqual([
      'text.superscript',
      'text.subscript',
      'text.color',
      'text.highlight',
      'text.find',
    ]);
    for (const item of createTextCommands()) {
      expect(item.group).toBe('Formatar');
      expect(item.description?.length ?? 0).toBeGreaterThan(8);
    }
  });
});
