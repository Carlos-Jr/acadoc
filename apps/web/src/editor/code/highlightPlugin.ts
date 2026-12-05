/**
 * Realce do texto dentro dos blocos de código.
 *
 * O realce é aplicado por decorações do ProseMirror: o texto do bloco continua
 * sendo texto (a cópia, o salvamento e a contagem de palavras não mudam), e as
 * cores vêm das classes `hljs-*` do highlight.js, estilizadas por tema em
 * `styles/code-theme.css`.
 */
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { codeLowlight, isCodeLanguage } from './lowlight';

interface HighlightNode {
  value?: string;
  children?: HighlightNode[];
  properties?: { className?: unknown };
}

interface HighlightLeaf {
  text: string;
  classes: string[];
}

function classNameOf(node: HighlightNode): string[] {
  const value = node.properties?.className;
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  if (typeof value === 'string') return value.split(/\s+/).filter(Boolean);
  return [];
}

/** Percorre a árvore do lowlight e junta as classes herdadas de cada trecho. */
function collectLeaves(
  nodes: readonly HighlightNode[],
  inherited: string[],
  out: HighlightLeaf[],
): void {
  for (const node of nodes) {
    const classes = [...inherited, ...classNameOf(node)];
    if (node.children) {
      collectLeaves(node.children, classes, out);
      continue;
    }
    if (typeof node.value === 'string' && node.value.length > 0) {
      out.push({ text: node.value, classes });
    }
  }
}

/** Trechos realçados de um bloco: `null` quando não há linguagem com gramática. */
export function highlightLeaves(language: unknown, text: string): HighlightLeaf[] | null {
  if (!isCodeLanguage(language) || text.length === 0) return null;
  const result = codeLowlight.highlight(language as string, text) as unknown as HighlightNode;
  const leaves: HighlightLeaf[] = [];
  collectLeaves(result.children ?? [], [], leaves);
  return leaves;
}

/** Decorações de todos os blocos de código do documento. */
export function codeHighlightDecorations(doc: ProseMirrorNode, nodeName = 'codeBlock'): DecorationSet {
  const decorations: Decoration[] = [];

  doc.descendants((node, position) => {
    if (node.type.name !== nodeName) return true;
    const leaves = highlightLeaves(node.attrs.language, node.textContent);
    if (!leaves) return false;

    let from = position + 1;
    for (const leaf of leaves) {
      const to = from + leaf.text.length;
      if (leaf.classes.length > 0) {
        decorations.push(Decoration.inline(from, to, { class: leaf.classes.join(' ') }));
      }
      from = to;
    }
    return false;
  });

  return DecorationSet.create(doc, decorations);
}

/**
 * Plugin das decorações. O documento é pequeno e os blocos são poucos: o
 * cálculo é refeito a cada mudança de conteúdo (trocar a linguagem também é
 * uma mudança de documento).
 */
export function codeHighlightPlugin(nodeName = 'codeBlock'): Plugin {
  const key = new PluginKey(`editmytexCodeHighlight:${nodeName}`);
  let plugin: Plugin;

  plugin = new Plugin({
    key,
    state: {
      init: (_config, { doc }) => codeHighlightDecorations(doc, nodeName),
      apply: (transaction, current) =>
        transaction.docChanged ? codeHighlightDecorations(transaction.doc, nodeName) : current,
    },
    props: {
      decorations(state) {
        return plugin.getState(state) ?? null;
      },
    },
  });

  return plugin;
}
