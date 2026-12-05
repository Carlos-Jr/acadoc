import { useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Italic,
  List,
  ListOrdered,
  Redo2,
  Search,
  Underline,
  Undo2,
} from 'lucide-react';
import { openCommandPalette } from '../app/commands/events';
import { EquationDialog, type EquationValue } from '../dialogs/EquationDialog';
import { insertEquation } from './insert';
import { InsertMenu, InsertShortcuts, shouldShowInsertShortcuts } from './InsertMenu';
import { useEditorMenu } from './menus/editorMenuStore';
import { Menu, MenuItem, Popover } from '../ui';
import { t } from '@editmytex/shared';

export interface ToolbarProps {
  editor: Editor;
  /**
   * Mantido para o capítulo que abre a barra de localizar por outros caminhos
   * (Ctrl+F e a paleta). A barra em si é enxuta e não exibe o botão.
   */
  onOpenFind?: (mode: 'find' | 'replace') => void;
}

/** Largura de um item da barra, incluindo as margens que o afastam dos vizinhos. */
function itemWidth(element: HTMLElement): number {
  const style = window.getComputedStyle(element);
  const margin = (value: string) => Number.parseFloat(value) || 0;
  return (
    element.getBoundingClientRect().width + margin(style.marginLeft) + margin(style.marginRight)
  );
}

/** Largura livre para o conteúdo da barra: a caixa de conteúdo, sem o preenchimento. */
function availableWidthOf(element: HTMLElement): number {
  const style = window.getComputedStyle(element);
  const padding = (value: string) => Number.parseFloat(value) || 0;
  return Math.max(0, element.clientWidth - padding(style.paddingLeft) - padding(style.paddingRight));
}

/**
 * Barra de ferramentas em uma linha (docs/UX-PRINCIPIOS.md, regra 4).
 *
 * Ficam visíveis: estilo do parágrafo, negrito, itálico, sublinhado, as duas
 * listas, o menu de alinhamento, os atalhos de inserção (figura, tabela,
 * quadro e equação), o botão "+" com o restante dos elementos acadêmicos,
 * desfazer/refazer e o campo "Buscar comando". Tudo o mais (tachado, cor,
 * realce, pendente, localizar, atalhos…) mora na paleta de comandos, nos
 * atalhos e no menu da seleção.
 *
 * Os quatro atalhos recolhem para dentro do menu "+" apenas quando não cabem:
 * a cada mudança de largura a barra mede os próprios itens e compara com o
 * espaço disponível, com histerese para não alternar a cada pixel.
 */
export function Toolbar({ editor }: ToolbarProps) {
  const equationOpen = useEditorMenu((state) => state.equationOpen);
  const setEquationOpen = useEditorMenu((state) => state.setEquationOpen);

  const toolbarRef = useRef<HTMLDivElement | null>(null);
  // Largura dos quatro atalhos, medida enquanto estão visíveis: é ela que
  // permite decidir se voltam a caber quando estão recolhidos.
  const shortcutsWidthRef = useRef(0);
  const [shortcutsShown, setShortcutsShown] = useState(true);

  useLayoutEffect(() => {
    const element = toolbarRef.current;
    if (!element) return;
    let active = true;

    const measure = (availableWidth: number) => {
      if (!active) return;

      const gap = Number.parseFloat(window.getComputedStyle(element).columnGap) || 0;
      const group = element.querySelector<HTMLElement>('.toolbar__insert-group');
      let items = 0;
      let contentWidth = 0;
      for (const child of element.children) {
        if (!(child instanceof HTMLElement)) continue;
        items += 1;
        // O espaçador é elástico: só as lacunas em volta dele contam.
        if (child.classList.contains('toolbar__spacer')) continue;
        contentWidth += itemWidth(child);
      }

      const groupWidth = group ? group.getBoundingClientRect().width : 0;
      if (groupWidth > 0) shortcutsWidthRef.current = groupWidth;

      const requiredWithShortcuts = contentWidth + gap * Math.max(0, items - 1);
      const fixedWidth = group ? requiredWithShortcuts - groupWidth - gap : requiredWithShortcuts;

      setShortcutsShown((current) =>
        shouldShowInsertShortcuts({
          shown: current,
          availableWidth,
          fixedWidth,
          shortcutsWidth: shortcutsWidthRef.current + gap,
        }),
      );
    };

    // O efeito de layout corrige o estado antes da primeira pintura, então os
    // atalhos nunca aparecem e somem na frente de quem está escrevendo.
    measure(availableWidthOf(element));

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver((entries) => {
        const entry = entries[0];
        measure(entry ? entry.contentRect.width : availableWidthOf(element));
      });
      observer.observe(element);
    }

    // A fonte carregada depois da primeira medida muda a largura dos textos.
    void document.fonts?.ready.then(() => measure(availableWidthOf(element)));

    return () => {
      active = false;
      observer?.disconnect();
    };
  }, []);

  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      let style = 'paragraph';
      if (current.isActive('heading', { level: 1 })) style = 'h1';
      else if (current.isActive('heading', { level: 2 })) style = 'h2';
      else if (current.isActive('heading', { level: 3 })) style = 'h3';
      else if (current.isActive('blockquote')) style = 'quote';

      return {
        style,
        bold: current.isActive('bold'),
        italic: current.isActive('italic'),
        underline: current.isActive('underline'),
        bulletList: current.isActive('bulletList'),
        orderedList: current.isActive('orderedList'),
        canUndo: current.can().undo(),
        canRedo: current.can().redo(),
        align: current.isActive({ textAlign: 'center' })
          ? 'center'
          : current.isActive({ textAlign: 'right' })
            ? 'right'
            : current.isActive({ textAlign: 'justify' })
              ? 'justify'
              : 'left',
        // Força uma nova renderização quando o capítulo vira somente leitura:
        // os atalhos de inserção releem a disponibilidade dos comandos.
        editable: current.isEditable,
      };
    },
  });

  const applyStyle = (value: string) => {
    const chain = editor.chain().focus();
    if (value === 'paragraph') chain.setParagraph().run();
    else if (value === 'quote') chain.setParagraph().toggleBlockquote().run();
    else if (value === 'h1') chain.setHeading({ level: 1 }).run();
    else if (value === 'h2') chain.setHeading({ level: 2 }).run();
    else if (value === 'h3') chain.setHeading({ level: 3 }).run();
  };

  return (
    <div className="toolbar" role="toolbar" aria-label={t('Formatação do texto')} ref={toolbarRef}>
      <select
        className="toolbar__style"
        aria-label={t('Estilo do parágrafo')}
        value={state.style}
        onChange={(event) => applyStyle(event.target.value)}
      >
        <option value="paragraph">{t('Texto')}</option>
        <option value="h1">{t('Título 1')}</option>
        <option value="h2">{t('Título 2')}</option>
        <option value="h3">{t('Título 3')}</option>
        <option value="quote">{t('Citação')}</option>
      </select>

      <span className="toolbar__separator" aria-hidden="true" />

      <button
        type="button"
        className={['toolbar__button', state.bold ? 'toolbar__button--active' : ''].join(' ')}
        aria-label={t('Negrito')}
        title={t('Negrito (Ctrl+B)')}
        aria-pressed={state.bold}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold size={18} />
      </button>
      <button
        type="button"
        className={['toolbar__button', state.italic ? 'toolbar__button--active' : ''].join(' ')}
        aria-label={t('Itálico')}
        title={t('Itálico (Ctrl+I)')}
        aria-pressed={state.italic}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic size={18} />
      </button>
      <button
        type="button"
        className={['toolbar__button', state.underline ? 'toolbar__button--active' : ''].join(' ')}
        aria-label={t('Sublinhado')}
        title={t('Sublinhado (Ctrl+U)')}
        aria-pressed={state.underline}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <Underline size={18} />
      </button>

      <span className="toolbar__separator" aria-hidden="true" />

      <button
        type="button"
        className={['toolbar__button', state.bulletList ? 'toolbar__button--active' : ''].join(' ')}
        aria-label={t('Lista com marcadores')}
        title={t('Lista com marcadores (Ctrl+Shift+8)')}
        aria-pressed={state.bulletList}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List size={18} />
      </button>
      <button
        type="button"
        className={['toolbar__button', state.orderedList ? 'toolbar__button--active' : ''].join(' ')}
        aria-label={t('Lista numerada')}
        title={t('Lista numerada (Ctrl+Shift+7)')}
        aria-pressed={state.orderedList}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered size={18} />
      </button>

      <Popover
        ariaLabel={t('Alinhamento')}
        trigger={(props) => (
          <button
            type="button"
            className="toolbar__button toolbar__button--split"
            aria-label={t('Alinhamento')}
            title={t('Alinhamento')}
            {...props}
          >
            {state.align === 'center' ? (
              <AlignCenter size={18} />
            ) : state.align === 'right' ? (
              <AlignRight size={18} />
            ) : state.align === 'justify' ? (
              <AlignJustify size={18} />
            ) : (
              <AlignLeft size={18} />
            )}
            <ChevronDown size={12} />
          </button>
        )}
      >
        {(close) => (
          <Menu label={t('Alinhamento')}>
            <MenuItem
              icon={<AlignLeft size={16} />}
              checked={state.align === 'left'}
              onSelect={() => {
                editor.chain().focus().setTextAlign('left').run();
                close();
              }}
            >
              {t('Alinhar à esquerda')}
            </MenuItem>
            <MenuItem
              icon={<AlignCenter size={16} />}
              checked={state.align === 'center'}
              onSelect={() => {
                editor.chain().focus().setTextAlign('center').run();
                close();
              }}
            >
              {t('Centralizar')}
            </MenuItem>
            <MenuItem
              icon={<AlignRight size={16} />}
              checked={state.align === 'right'}
              onSelect={() => {
                editor.chain().focus().setTextAlign('right').run();
                close();
              }}
            >
              {t('Alinhar à direita')}
            </MenuItem>
            <MenuItem
              icon={<AlignJustify size={16} />}
              checked={state.align === 'justify'}
              onSelect={() => {
                editor.chain().focus().setTextAlign('justify').run();
                close();
              }}
            >
              {t('Justificar')}
            </MenuItem>
          </Menu>
        )}
      </Popover>

      <span className="toolbar__separator" aria-hidden="true" />

      {shortcutsShown ? <InsertShortcuts editor={editor} /> : null}
      <InsertMenu editor={editor} compact={!shortcutsShown} />

      <span className="toolbar__spacer" />

      <button
        type="button"
        className="toolbar__button toolbar__button--quiet"
        aria-label={t('Desfazer')}
        title={t('Desfazer (Ctrl+Z)')}
        disabled={!state.canUndo}
        onClick={() => editor.chain().focus().undo().run()}
      >
        <Undo2 size={17} />
      </button>
      <button
        type="button"
        className="toolbar__button toolbar__button--quiet"
        aria-label={t('Refazer')}
        title={t('Refazer (Ctrl+Shift+Z)')}
        disabled={!state.canRedo}
        onClick={() => editor.chain().focus().redo().run()}
      >
        <Redo2 size={17} />
      </button>

      <button
        type="button"
        className="toolbar__search"
        aria-label={t('Buscar comando (Ctrl+K)')}
        title={t('Buscar comando (Ctrl+K)')}
        onClick={openCommandPalette}
      >
        <Search size={15} aria-hidden="true" />
        <span className="toolbar__search-label">{t('Buscar comando…')}</span>
        <kbd className="toolbar__search-key">{t('Ctrl+K')}</kbd>
      </button>

      <EquationDialog
        open={equationOpen}
        mode="insert"
        onClose={() => setEquationOpen(false)}
        onSubmit={(value: EquationValue) => {
          insertEquation(editor, value);
          setEquationOpen(false);
        }}
      />
    </div>
  );
}
