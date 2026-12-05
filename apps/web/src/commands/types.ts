/**
 * Lista única de comandos do editMytex (veja docs/UX-PRINCIPIOS.md).
 * Paleta de comandos (Ctrl+K), menu "/" do texto, atalhos e botões leem estas definições.
 */
import type { Editor } from '@tiptap/core';
import type { LucideIcon } from 'lucide-react';
import type { DocumentLanguage, ProjectRole } from '@editmytex/shared';

export type CommandGroup =
  | 'Inserir'      // elementos no ponto do cursor (também aparecem no menu "/")
  | 'Formatar'     // estilo de parágrafo e de texto
  | 'Ir para'      // capítulos, seções, figuras, tabelas, equações, referências
  | 'Documento'    // configurações, verificação, PDF, exportação, histórico
  | 'Projeto'      // compartilhar, duplicar, lista de projetos
  | 'Assistente'   // ações do Assistente de escrita
  | 'Exibir'       // painéis, modo foco, revisão de estilo
  | 'Conta';       // trocar senha, sair, administração

export interface CommandContext {
  projectId: string | null;
  chapterId: string | null;
  editor: Editor | null;
  role: ProjectRole | null;
  language: DocumentLanguage;
  /** Há texto selecionado no editor */
  hasSelection: boolean;
  navigate: (to: string) => void;
}

export interface Command {
  /** Identificador estável, ex.: 'insert.equation', 'doc.generate-pdf', 'goto.chapter.<id>' */
  id: string;
  title: string;
  /** Uma frase curta, com inicial maiúscula, do que o comando faz */
  description?: string;
  group: CommandGroup;
  /** Sinônimos e termos em português e inglês usados pela busca */
  keywords?: string[];
  /** Atalho exibido, ex.: 'Ctrl+Shift+F' (o registro do atalho é responsabilidade do módulo dono) */
  shortcut?: string;
  icon?: LucideIcon;
  /** true = também aparece no menu "/" do texto */
  slash?: boolean;
  /** Comando disponível no contexto atual (ex.: exige editor, exige papel editor, exige seleção) */
  isAvailable?: (ctx: CommandContext) => boolean;
  run: (ctx: CommandContext) => void | Promise<void>;
}

/** Fonte de comandos: lista fixa ou gerada a partir do contexto (ex.: "Ir para o capítulo X"). */
export type CommandSource = Command[] | ((ctx: CommandContext) => Command[]);
