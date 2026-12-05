/**
 * Comandos de aplicação (fonte "app"): Documento, Projeto, Exibir, Assistente
 * e Conta. São a mesma lista que alimenta a paleta, os menus e os botões: cada
 * comando traz nome, descrição, palavras-chave, ícone e atalho.
 *
 * As ações falam com o resto da interface por eventos já existentes
 * (`editmytex:open-settings`, `editmytex:open-history`, `editmytex:assistant`, …), então
 * os comandos funcionam de qualquer tela, sem depender de props.
 */
import {
  BookmarkCheck,
  Copy,
  Download,
  FileArchive,
  FileCode,
  FileText,
  FolderOpen,
  History,
  ImagePlus,
  KeyRound,
  Keyboard,
  Languages,
  LayoutDashboard,
  Library,
  ListTree,
  LogOut,
  MessageSquare,
  PanelLeftClose,
  PenLine,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  SpellCheck,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import type { Command, CommandContext } from '../../commands/types';
import { openCommandPalette } from './events';
import { t, UI_LOCALE_NAMES } from '@editmytex/shared';
import { otherUiLocale, setUiLocale } from '../../i18n/locale';

/** Aba de "Configurações do documento" que o comando abre. */
export type SettingsTab =
  | 'modelo'
  | 'informacoes'
  | 'elementos'
  | 'pretextuais'
  | 'arquivos'
  | 'formatacao'
  | 'rodape';

export interface AppCommandOptions {
  /** O usuário da sessão é administrador. */
  isAdmin?: boolean;
  /** A revisão de estilo está ligada agora (muda o texto do comando). */
  styleReviewEnabled?: boolean;
  /** O Assistente está disponível para este usuário. */
  assistantEnabled?: boolean;
}

function dispatch(name: string, detail?: unknown): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

/** Baixa um arquivo gerado pelo servidor sem sair da página. */
export function downloadProjectExport(
  projectId: string,
  format: 'docx' | 'zip' | 'md',
): void {
  if (typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = `/api/projects/${encodeURIComponent(projectId)}/export?format=${format}`;
  link.rel = 'noopener';
  link.download = '';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/** Pede ao Assistente uma legenda para a figura que estiver no cursor. */
export function suggestCaptionForFigure(context: CommandContext): void {
  const editor = context.editor;
  if (!editor) return;
  const position = editor.state.selection.from;
  const node = editor.state.doc.nodeAt(position);
  if (!node || node.type.name !== 'figure') return;
  dispatch('editmytex:assistant', {
    mode: 'caption',
    editor,
    pos: position,
    figure: {
      imageId: String(node.attrs.imageId ?? ''),
      filename: '',
      label: String(node.attrs.label ?? ''),
    },
    caption: String(node.attrs.caption ?? ''),
  });
}

/** Continua o texto a partir do cursor (mesmo evento do comando "/assistente"). */
export function continueWriting(context: CommandContext): void {
  const editor = context.editor;
  if (!editor) return;
  dispatch('editmytex:assistant', {
    mode: 'continue',
    editor,
    pos: editor.state.selection.from,
  });
}

/**
 * Abre o Assistente sobre o trecho selecionado.
 *
 * O popover da seleção é montado junto do texto; o comando aciona o mesmo
 * botão que o usuário vê. Sem seleção, cai no modo "continuar escrevendo".
 */
export function openAssistantForSelection(context: CommandContext): void {
  if (typeof document !== 'undefined') {
    const bubble = document.querySelector<HTMLButtonElement>('.assistant-bubble-button');
    if (bubble) {
      bubble.click();
      return;
    }
  }
  continueWriting(context);
}

const SETTINGS_TABS: Array<{ tab: SettingsTab; label: string; keywords: string[] }> = [
  { tab: 'modelo', label: t('Modelo'), keywords: ['modelo', 'tcc', 'artigo', t('dissertação'), 'tese'] },
  {
    tab: 'informacoes',
    label: t('Informações acadêmicas'),
    keywords: [t('título'), t('autor'), t('orientador'), t('instituição'), 'resumo', 'palavras-chave'],
  },
  { tab: 'elementos', label: t('Elementos'), keywords: ['capa', t('sumário'), t('lista de figuras')] },
  {
    tab: 'pretextuais',
    label: t('Elementos pré-textuais'),
    keywords: [t('dedicatória'), 'agradecimentos', t('epígrafe')],
  },
  { tab: 'arquivos', label: t('Arquivos'), keywords: [t('capítulos'), t('incluir no pdf'), 'ordem'] },
  { tab: 'formatacao', label: t('Formatação'), keywords: ['fonte', t('espaçamento'), 'margem', t('citação')] },
  {
    tab: 'rodape',
    label: t('Rodapé'),
    keywords: [t('rodapé'), t('número da página'), t('título do documento'), t('nome do capítulo')],
  },
];

const requiresProject = (context: CommandContext): boolean => Boolean(context.projectId);

/** Comandos do grupo Documento. */
function documentCommands(): Command[] {
  return [
    {
      id: 'doc.generate-pdf',
      title: t('Gerar PDF'),
      description: t('Compila o documento e abre o PDF gerado.'),
      group: 'Documento',
      keywords: ['pdf', 'baixar', 'download', 'gerar', 'compilar', 'imprimir'],
      icon: Download,
      isAvailable: requiresProject,
      run: () => dispatch('editmytex:generate-pdf'),
    },
    {
      id: 'doc.generate-pdf-draft',
      title: t('Gerar PDF rápido (rascunho)'),
      description: t('Gera um PDF direto do texto, sem capa, sumário ou pré-textuais.'),
      group: 'Documento',
      keywords: ['pdf', t('rápido'), 'rascunho', 'preview', t('prévia'), 'compilar'],
      icon: Zap,
      isAvailable: requiresProject,
      run: () => dispatch('editmytex:generate-pdf', { mode: 'draft' }),
    },
    ...SETTINGS_TABS.map<Command>((entry) => ({
      id: `doc.settings.${entry.tab}`,
      title: t('Configurações: {label}', { label: entry.label }),
      description: t('Abre “Configurações do documento” na aba {label}.', { label: entry.label }),
      group: 'Documento',
      keywords: [t('configurações'), 'documento', entry.tab, ...entry.keywords],
      icon: Settings,
      isAvailable: requiresProject,
      run: () => dispatch('editmytex:open-settings', { tab: entry.tab }),
    })),
    {
      id: 'doc.verify',
      title: t('Verificar documento'),
      description: t('Aponta problemas de estrutura, referências e configurações.'),
      group: 'Documento',
      keywords: ['verificar', t('revisão'), 'problemas', 'checar', 'conferir', t('pendências')],
      icon: ShieldCheck,
      isAvailable: requiresProject,
      run: () => dispatch('editmytex:open-review'),
    },
    {
      id: 'doc.history',
      title: t('Histórico'),
      description: t('Abre a linha do tempo com os pontos já salvos.'),
      group: 'Documento',
      keywords: [t('histórico'), t('versões'), 'pontos', t('linha do tempo'), 'voltar'],
      shortcut: 'Ctrl+Alt+H',
      icon: History,
      isAvailable: requiresProject,
      run: () => dispatch('editmytex:open-history'),
    },
    {
      id: 'doc.save-point',
      title: t('Salvar ponto agora'),
      description: t('Cria um ponto no histórico com o texto atual.'),
      group: 'Documento',
      keywords: ['salvar', 'ponto', t('versão'), 'marcar', 'snapshot'],
      icon: BookmarkCheck,
      isAvailable: requiresProject,
      run: () => dispatch('editmytex:save-point'),
    },
    {
      id: 'doc.export-docx',
      title: t('Exportar Word'),
      description: t('Baixa o documento em .docx para revisar fora do editMytex.'),
      group: 'Documento',
      keywords: ['exportar', 'word', 'docx', 'baixar', 'download'],
      icon: FileText,
      isAvailable: requiresProject,
      run: (context) => {
        if (context.projectId) downloadProjectExport(context.projectId, 'docx');
      },
    },
    {
      id: 'doc.export-md',
      title: t('Exportar Markdown'),
      description: t('Baixa o documento em .md com as citações e referências formatadas.'),
      group: 'Documento',
      keywords: ['exportar', 'markdown', 'md', 'texto', 'baixar', 'download'],
      icon: FileCode,
      isAvailable: requiresProject,
      run: (context) => {
        if (context.projectId) downloadProjectExport(context.projectId, 'md');
      },
    },
    {
      id: 'doc.export-zip',
      title: t('Exportar fontes'),
      description: t('Baixa capítulos, referências e imagens em .zip.'),
      group: 'Documento',
      keywords: ['exportar', 'zip', 'fontes', 'markdown', 'latex', 'baixar'],
      icon: FileArchive,
      isAvailable: requiresProject,
      run: (context) => {
        if (context.projectId) downloadProjectExport(context.projectId, 'zip');
      },
    },
  ];
}

/** Comandos do grupo Projeto. */
function projectCommands(): Command[] {
  return [
    {
      id: 'project.share',
      title: t('Compartilhar'),
      description: t('Convida orientador ou colega para ler, comentar ou editar.'),
      group: 'Projeto',
      keywords: ['compartilhar', t('orientador'), 'colaborador', 'convidar', 'revisor', 'membros'],
      icon: Share2,
      isAvailable: (context) => Boolean(context.projectId) && context.role === 'owner',
      run: () => dispatch('editmytex:open-share'),
    },
    {
      id: 'project.duplicate',
      title: t('Duplicar projeto'),
      description: t('Cria uma cópia completa do projeto e abre a cópia.'),
      group: 'Projeto',
      keywords: ['duplicar', 'copiar', 'clone', t('cópia')],
      icon: Copy,
      isAvailable: requiresProject,
      run: () => dispatch('editmytex:duplicate-project'),
    },
    {
      id: 'project.list',
      title: t('Ir para a lista de projetos'),
      description: t('Volta para a tela com todos os seus projetos.'),
      group: 'Projeto',
      keywords: ['projetos', 'lista', t('início'), 'painel', 'voltar'],
      icon: FolderOpen,
      run: (context) => context.navigate('/'),
    },
  ];
}

const PANEL_COMMANDS: Array<{ id: string; title: string; keywords: string[]; icon: LucideIcon }> = [
  { id: 'view.panel.documents', title: t('Painel: Documentos'), keywords: ['documentos', t('capítulos'), 'painel'], icon: FileText },
  { id: 'view.panel.structure', title: t('Painel: Estrutura'), keywords: ['estrutura', t('sumário'), t('títulos'), 'painel'], icon: ListTree },
  { id: 'view.panel.resources', title: t('Painel: Recursos'), keywords: ['recursos', 'imagens', t('referências'), 'siglas', 'painel'], icon: Library },
  { id: 'view.panel.comments', title: t('Painel: Comentários'), keywords: [t('comentários'), t('revisão'), 'painel'], icon: MessageSquare },
  { id: 'view.panel.writing', title: t('Painel: Escrita'), keywords: ['escrita', 'notas', 'frases', t('estatísticas'), 'painel'], icon: PenLine },
];

/** Comandos do grupo Exibir. */
function viewCommands(options: AppCommandOptions): Command[] {
  const panels: Command[] = PANEL_COMMANDS.map((panel) => ({
    id: panel.id,
    title: panel.title,
    description: t('Abre o painel lateral correspondente.'),
    group: 'Exibir',
    keywords: panel.keywords,
    icon: panel.icon,
    isAvailable: requiresProject,
    run: () => dispatch('editmytex:open-panel', { panel: panel.id.replace('view.panel.', '') }),
  }));

  return [
    ...panels,
    {
      id: 'view.toggle-panel',
      title: t('Recolher ou expandir o painel'),
      description: t('Libera a largura do painel lateral para o texto.'),
      group: 'Exibir',
      keywords: ['painel', 'recolher', 'expandir', 'lateral', 'largura'],
      shortcut: 'Ctrl+\\',
      icon: PanelLeftClose,
      isAvailable: requiresProject,
      run: () => dispatch('editmytex:toggle-panel'),
    },
    {
      id: 'view.style-review',
      title: options.styleReviewEnabled ? t('Desligar revisão de estilo') : t('Ligar revisão de estilo'),
      description: t('Marca no texto repetições e vícios de escrita acadêmica.'),
      group: 'Exibir',
      keywords: ['estilo', t('revisão'), t('clichê'), t('advérbio'), t('repetição')],
      icon: SpellCheck,
      isAvailable: requiresProject,
      run: () => dispatch('editmytex:toggle-style-review'),
    },
    {
      id: 'view.shortcuts',
      title: t('Atalhos de teclado'),
      description: t('Lista os atalhos do editor e do aplicativo.'),
      group: 'Exibir',
      keywords: ['atalhos', 'teclado', 'comandos', 'ajuda'],
      shortcut: 'Ctrl+/',
      icon: Keyboard,
      isAvailable: requiresProject,
      run: () => dispatch('editmytex:open-shortcuts'),
    },
    {
      id: 'view.palette',
      title: t('Buscar comando'),
      description: t('Abre a paleta de comandos do editMytex.'),
      group: 'Exibir',
      keywords: ['paleta', 'comandos', 'buscar', 'procurar'],
      shortcut: 'Ctrl+K',
      icon: LayoutDashboard,
      run: openCommandPalette,
    },
  ];
}

/** Comandos do grupo Assistente (usa os eventos existentes). */
function assistantCommands(options: AppCommandOptions): Command[] {
  const enabled = options.assistantEnabled ?? false;
  return [
    {
      id: 'assistant.selection',
      title: t('Abrir Assistente na seleção'),
      description: t('Reescreve o trecho selecionado mantendo as citações.'),
      group: 'Assistente',
      keywords: ['assistente', 'reescrever', 'corrigir', t('seleção'), 'texto'],
      icon: Sparkles,
      isAvailable: (context) => enabled && Boolean(context.editor) && context.hasSelection,
      run: (context) => openAssistantForSelection(context),
    },
    {
      id: 'assistant.continue',
      title: t('Continuar escrevendo'),
      description: t('Continua o texto a partir do cursor.'),
      group: 'Assistente',
      keywords: ['assistente', 'continuar', 'escrever', t('parágrafo'), 'texto'],
      icon: Sparkles,
      isAvailable: (context) => enabled && Boolean(context.editor),
      run: (context) => continueWriting(context),
    },
    {
      id: 'assistant.caption',
      title: t('Sugerir legenda da figura'),
      description: t('Pede ao Assistente uma legenda para a figura do cursor.'),
      group: 'Assistente',
      keywords: ['assistente', 'legenda', 'figura', 'imagem', 'sugerir'],
      icon: ImagePlus,
      isAvailable: (context) => enabled && Boolean(context.editor),
      run: (context) => suggestCaptionForFigure(context),
    },
  ];
}

/** Comandos do grupo Conta. */
function accountCommands(options: AppCommandOptions): Command[] {
  const commands: Command[] = [
    {
      id: 'account.password',
      title: t('Trocar senha'),
      description: t('Define uma nova senha para a sua conta.'),
      group: 'Conta',
      keywords: ['senha', t('segurança'), 'conta', 'alterar'],
      icon: KeyRound,
      run: () => dispatch('editmytex:account-password'),
    },
    {
      id: 'account.language',
      title: t('Idioma da interface: {0}', { 0: UI_LOCALE_NAMES[otherUiLocale()] }),
      description: t('Mostra o editMytex em {0}. A página é recarregada.', {
        0: UI_LOCALE_NAMES[otherUiLocale()],
      }),
      group: 'Conta',
      keywords: [t('idioma'), 'language', 'english', 'português', t('tradução')],
      icon: Languages,
      run: () => setUiLocale(otherUiLocale()),
    },
    {
      id: 'account.logout',
      title: t('Sair'),
      description: t('Encerra a sessão neste navegador.'),
      group: 'Conta',
      keywords: ['sair', 'logout', 'encerrar', t('sessão')],
      icon: LogOut,
      run: () => dispatch('editmytex:account-logout'),
    },
  ];

  if (options.isAdmin) {
    commands.push({
      id: 'account.admin',
      title: t('Administração'),
      description: t('Abre a gestão de usuários e as configurações do sistema.'),
      group: 'Conta',
      keywords: [t('administração'), 'admin', t('usuários'), 'sistema'],
      icon: Users,
      run: () => dispatch('editmytex:account-admin'),
    });
  }

  return commands;
}

/**
 * Lista completa dos comandos de aplicação.
 *
 * É uma lista fixa (não depende do contexto para existir): a disponibilidade de
 * cada comando é decidida por `isAvailable`, que o registro avalia ao abrir.
 */
export function createAppCommands(options: AppCommandOptions = {}): Command[] {
  return [
    ...documentCommands(),
    ...projectCommands(),
    ...viewCommands(options),
    ...assistantCommands(options),
    ...accountCommands(options),
  ];
}
