import { useEffect, useMemo, useRef, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  BookOpen,
  ChevronDown,
  Flag,
  Highlighter,
  Image,
  Italic,
  Keyboard,
  Link2,
  List,
  ListOrdered,
  MoreHorizontal,
  Palette,
  Quote,
  Redo2,
  Search,
  Sigma,
  Strikethrough,
  StickyNote,
  Table2,
  Underline,
  Undo2,
} from 'lucide-react';
import { errorMessage } from '../api/client';
import { useUploadImage } from '../api/hooks';
import { EquationDialog, type EquationValue } from '../dialogs/EquationDialog';
import { useProjectData } from './projectStore';
import { insertEquation, insertFigure, insertFootnote } from './insert';
import { Dialog, Menu, MenuItem, Popover, TextField, useToast } from '../ui';
import { useEditorMenu } from './menus/editorMenuStore';
import { selectionAnchor } from './menus/anchor';

const TEXT_COLORS = [
  { value: '#1b1b23', label: 'Preto' },
  { value: '#6b6b7b', label: 'Cinza' },
  { value: '#c0392b', label: 'Vermelho' },
  { value: '#c97a1a', label: 'Laranja' },
  { value: '#2f8f5b', label: 'Verde' },
  { value: '#2f6fdb', label: 'Azul' },
  { value: '#5b4bdb', label: 'Roxo' },
  { value: '#b34b8e', label: 'Rosa' },
];

const HIGHLIGHT_COLORS = [
  { value: '#fef08a', label: 'Amarelo' },
  { value: '#bbf7d0', label: 'Verde' },
  { value: '#bfdbfe', label: 'Azul' },
  { value: '#fecdd3', label: 'Rosa' },
  { value: '#e9d5ff', label: 'Lilás' },
  { value: '#fed7aa', label: 'Laranja' },
];

interface ToolbarProps {
  editor: Editor;
  /** Abre a barra de localizar ('find') ou de substituir ('replace'). */
  onOpenFind: (mode: 'find' | 'replace') => void;
}

/** Itens menos usados, que vão para o menu "Mais" quando falta largura. */
type OptionalItem = 'pending' | 'link' | 'crossref' | 'table' | 'find' | 'shortcuts';

const BUTTON_WIDTH = 36;
const SEPARATOR_WIDTH = 19;
const STYLE_WIDTH = 120;
const MORE_WIDTH = SEPARATOR_WIDTH + BUTTON_WIDTH;

/**
 * Largura dos itens fixos (desfazer/refazer, estilo, formatação, listas,
 * alinhamento e inserções acadêmicas essenciais). Tudo o que é ocasional fica
 * no menu "Mais", que só devolve itens quando a janela é bem larga.
 */
const BASE_WIDTH =
  BUTTON_WIDTH * 2 + SEPARATOR_WIDTH + STYLE_WIDTH + SEPARATOR_WIDTH +
  BUTTON_WIDTH * 4 + 46 + BUTTON_WIDTH + SEPARATOR_WIDTH +
  BUTTON_WIDTH * 2 + 46 + SEPARATOR_WIDTH +
  BUTTON_WIDTH * 4 +
  36; // padding horizontal

/** Largura a partir da qual o menu "Mais" começa a devolver itens à barra. */
const COMFORTABLE_WIDTH = 1400;

const OPTIONAL_ORDER: OptionalItem[] = [
  'pending',
  'link',
  'crossref',
  'table',
  'find',
  'shortcuts',
];
/** Ordem em que os itens saem da barra quando o espaço aperta. */
const HIDE_ORDER: OptionalItem[] = [
  'find',
  'shortcuts',
  'pending',
  'table',
  'link',
  'crossref',
];

function fits(available: number, hidden: ReadonlySet<OptionalItem>): boolean {
  const visible = OPTIONAL_ORDER.filter((item) => !hidden.has(item));
  const findGroup = visible.includes('find') || visible.includes('shortcuts');
  const used =
    BASE_WIDTH +
    visible.length * BUTTON_WIDTH +
    (findGroup ? SEPARATOR_WIDTH : 0) +
    (hidden.size > 0 ? MORE_WIDTH : 0);
  return used <= available;
}

/** Itens que não cabem na largura disponível, na ordem de prioridade de saída. */
export function overflowItems(available: number): Set<OptionalItem> {
  const hidden = new Set<OptionalItem>(OPTIONAL_ORDER);
  // Em larguras normais a barra fica enxuta: só os itens essenciais e o "Mais".
  if (available < COMFORTABLE_WIDTH) return hidden;

  hidden.clear();
  if (fits(available, hidden)) return hidden;
  for (const item of HIDE_ORDER) {
    hidden.add(item);
    if (fits(available, hidden)) return hidden;
  }
  return hidden;
}

export function Toolbar({ editor, onOpenFind }: ToolbarProps) {
  const projectId = useProjectData((state) => state.projectId);
  const upload = useUploadImage(projectId ?? '');
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const [availableWidth, setAvailableWidth] = useState(1200);

  // A largura disponível decide quais itens permanecem na barra.
  useEffect(() => {
    const element = toolbarRef.current;
    if (!element) return;

    const measure = () => setAvailableWidth(element.getBoundingClientRect().width);
    measure();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const hidden = useMemo(() => overflowItems(availableWidth), [availableWidth]);
  const showPending = !hidden.has('pending');
  const showLink = !hidden.has('link');
  const showCrossRef = !hidden.has('crossref');
  const showTable = !hidden.has('table');
  const showFind = !hidden.has('find');
  const showShortcuts = !hidden.has('shortcuts');
  const showFindGroup = showFind || showShortcuts;

  const equationOpen = useEditorMenu((state) => state.equationOpen);
  const setEquationOpen = useEditorMenu((state) => state.setEquationOpen);
  const openPicker = useEditorMenu((state) => state.openPicker);
  const setShortcutsOpen = useEditorMenu((state) => state.setShortcutsOpen);

  const [linkOpen, setLinkOpen] = useState(false);
  const [linkHref, setLinkHref] = useState('');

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
        strike: current.isActive('strike'),
        highlight: current.isActive('highlight'),
        link: current.isActive('link'),
        bulletList: current.isActive('bulletList'),
        orderedList: current.isActive('orderedList'),
        pending: current.isActive('pending'),
        canUndo: current.can().undo(),
        canRedo: current.can().redo(),
        align: current.isActive({ textAlign: 'center' })
          ? 'center'
          : current.isActive({ textAlign: 'right' })
            ? 'right'
            : current.isActive({ textAlign: 'justify' })
              ? 'justify'
              : 'left',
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

  const applyColor = (color: string | null) => {
    if (color) editor.chain().focus().setColor(color).run();
    else editor.chain().focus().unsetColor().run();
  };

  const applyHighlight = (color: string | null) => {
    if (color) editor.chain().focus().setHighlight({ color }).run();
    else editor.chain().focus().unsetHighlight().run();
  };

  const openLinkDialog = () => {
    setLinkHref((editor.getAttributes('link').href as string | undefined) ?? '');
    setLinkOpen(true);
  };

  const applyLink = () => {
    const raw = linkHref.trim();
    if (!raw) {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      setLinkOpen(false);
      return;
    }
    const href = /^(https?:\/\/|mailto:|#|\/)/.test(raw) ? raw : `https://${raw}`;
    if (editor.state.selection.empty) {
      editor
        .chain()
        .focus()
        .insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] })
        .run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    }
    setLinkOpen(false);
  };

  const uploadImage = (file: File) => {
    if (!projectId) return;
    upload.mutate(file, {
      onSuccess: (image) => {
        insertFigure(editor, image);
        toast.push('Imagem adicionada.');
      },
      onError: (error) => toast.push(errorMessage(error, 'Não foi possível enviar a imagem.'), 'error'),
    });
  };

  return (
    <div
      ref={toolbarRef}
      className="toolbar"
      role="toolbar"
      aria-label="Formatação do texto"
    >
      <button
        type="button"
        className="toolbar__button"
        aria-label="Desfazer"
        title="Desfazer (Ctrl+Z)"
        disabled={!state.canUndo}
        onClick={() => editor.chain().focus().undo().run()}
      >
        <Undo2 size={18} />
      </button>
      <button
        type="button"
        className="toolbar__button"
        aria-label="Refazer"
        title="Refazer (Ctrl+Shift+Z)"
        disabled={!state.canRedo}
        onClick={() => editor.chain().focus().redo().run()}
      >
        <Redo2 size={18} />
      </button>

      <span className="toolbar__separator" aria-hidden="true" />

      <select
        className="toolbar__style"
        aria-label="Estilo do parágrafo"
        value={state.style}
        onChange={(event) => applyStyle(event.target.value)}
      >
        <option value="paragraph">Texto</option>
        <option value="h1">Título 1</option>
        <option value="h2">Título 2</option>
        <option value="h3">Título 3</option>
        <option value="quote">Citação</option>
      </select>

      <span className="toolbar__separator" aria-hidden="true" />

      <button
        type="button"
        className={['toolbar__button', state.bold ? 'toolbar__button--active' : ''].join(' ')}
        aria-label="Negrito"
        aria-pressed={state.bold}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold size={18} />
      </button>
      <button
        type="button"
        className={['toolbar__button', state.italic ? 'toolbar__button--active' : ''].join(' ')}
        aria-label="Itálico"
        aria-pressed={state.italic}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic size={18} />
      </button>
      <button
        type="button"
        className={['toolbar__button', state.underline ? 'toolbar__button--active' : ''].join(' ')}
        aria-label="Sublinhado"
        aria-pressed={state.underline}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <Underline size={18} />
      </button>
      <button
        type="button"
        className={['toolbar__button', state.strike ? 'toolbar__button--active' : ''].join(' ')}
        aria-label="Tachado"
        aria-pressed={state.strike}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <Strikethrough size={18} />
      </button>

      <Popover
        ariaLabel="Cor do texto"
        trigger={(props) => (
          <button
            type="button"
            className="toolbar__button toolbar__button--split"
            aria-label="Cor do texto"
            title="Cor do texto"
            {...props}
          >
            <span className="toolbar__color-icon">
              <Palette size={17} />
              <span className="toolbar__color-line" />
            </span>
            <ChevronDown size={12} />
          </button>
        )}
      >
        {(close) => (
          <div className="color-palette" role="group" aria-label="Cores do texto">
            {TEXT_COLORS.map((color) => (
              <button
                key={color.value}
                type="button"
                className="color-palette__swatch"
                style={{ background: color.value }}
                aria-label={color.label}
                title={color.label}
                onClick={() => {
                  applyColor(color.value);
                  close();
                }}
              />
            ))}
            <button
              type="button"
              className="color-palette__clear"
              onClick={() => {
                applyColor(null);
                close();
              }}
            >
              Remover cor
            </button>
          </div>
        )}
      </Popover>

      <Popover
        ariaLabel="Realce"
        trigger={(props) => (
          <button
            type="button"
            className={['toolbar__button', state.highlight ? 'toolbar__button--active' : ''].join(' ')}
            aria-label="Realce"
            title="Realce"
            {...props}
          >
            <Highlighter size={18} />
          </button>
        )}
      >
        {(close) => (
          <div className="color-palette" role="group" aria-label="Cores de realce">
            {HIGHLIGHT_COLORS.map((color) => (
              <button
                key={color.value}
                type="button"
                className="color-palette__swatch"
                style={{ background: color.value }}
                aria-label={color.label}
                title={color.label}
                onClick={() => {
                  applyHighlight(color.value);
                  close();
                }}
              />
            ))}
            <button
              type="button"
              className="color-palette__clear"
              onClick={() => {
                applyHighlight(null);
                close();
              }}
            >
              Remover realce
            </button>
          </div>
        )}
      </Popover>

      <span className="toolbar__separator" aria-hidden="true" />

      <button
        type="button"
        className={['toolbar__button', state.bulletList ? 'toolbar__button--active' : ''].join(' ')}
        aria-label="Lista com marcadores"
        aria-pressed={state.bulletList}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List size={18} />
      </button>
      <button
        type="button"
        className={['toolbar__button', state.orderedList ? 'toolbar__button--active' : ''].join(' ')}
        aria-label="Lista numerada"
        aria-pressed={state.orderedList}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered size={18} />
      </button>

      <Popover
        ariaLabel="Alinhamento"
        trigger={(props) => (
          <button
            type="button"
            className="toolbar__button toolbar__button--split"
            aria-label="Alinhamento"
            title="Alinhamento"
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
          <Menu label="Alinhamento">
            <MenuItem
              icon={<AlignLeft size={16} />}
              checked={state.align === 'left'}
              onSelect={() => {
                editor.chain().focus().setTextAlign('left').run();
                close();
              }}
            >
              Alinhar à esquerda
            </MenuItem>
            <MenuItem
              icon={<AlignCenter size={16} />}
              checked={state.align === 'center'}
              onSelect={() => {
                editor.chain().focus().setTextAlign('center').run();
                close();
              }}
            >
              Centralizar
            </MenuItem>
            <MenuItem
              icon={<AlignRight size={16} />}
              checked={state.align === 'right'}
              onSelect={() => {
                editor.chain().focus().setTextAlign('right').run();
                close();
              }}
            >
              Alinhar à direita
            </MenuItem>
            <MenuItem
              icon={<AlignJustify size={16} />}
              checked={state.align === 'justify'}
              onSelect={() => {
                editor.chain().focus().setTextAlign('justify').run();
                close();
              }}
            >
              Justificar
            </MenuItem>
          </Menu>
        )}
      </Popover>

      <span className="toolbar__separator" aria-hidden="true" />

      <button
        type="button"
        className="toolbar__button"
        aria-label="Inserir imagem"
        title="Inserir imagem"
        disabled={upload.isPending}
        onClick={() => fileRef.current?.click()}
      >
        <Image size={18} />
      </button>
      <input
        ref={fileRef}
        type="file"
        className="visually-hidden"
        accept="image/png,image/jpeg,image/svg+xml"
        aria-label="Arquivo de imagem"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) uploadImage(file);
          event.target.value = '';
        }}
      />

      <button
        type="button"
        className="toolbar__button"
        aria-label="Inserir equação"
        title="Inserir equação"
        onClick={() => setEquationOpen(true)}
      >
        <Sigma size={18} />
      </button>

      <button
        type="button"
        className="toolbar__button"
        aria-label="Inserir citação"
        title="Inserir citação"
        onClick={() => openPicker('citation', selectionAnchor(editor))}
      >
        <Quote size={18} />
      </button>

      <button
        type="button"
        className="toolbar__button"
        aria-label="Inserir nota de rodapé"
        title="Inserir nota de rodapé (Ctrl+Enter)"
        onClick={() => insertFootnote(editor)}
      >
        <StickyNote size={18} />
      </button>

      {showPending ? (
        <button
          type="button"
          className={['toolbar__button', state.pending ? 'toolbar__button--active' : ''].join(' ')}
          aria-label="Marcar como pendente"
          title="Marcar como pendente (Ctrl+Shift+P)"
          aria-pressed={state.pending}
          onClick={() => editor.chain().focus().toggleMark('pending').run()}
        >
          <Flag size={18} />
        </button>
      ) : null}

      {showLink ? (
        <button
          type="button"
          className={['toolbar__button', state.link ? 'toolbar__button--active' : ''].join(' ')}
          aria-label="Inserir link"
          title="Inserir link"
          onClick={openLinkDialog}
        >
          <Link2 size={18} />
        </button>
      ) : null}

      {showCrossRef ? (
        <button
          type="button"
          className="toolbar__button"
          aria-label="Referência cruzada"
          title="Referência cruzada"
          onClick={() => openPicker('crossref', selectionAnchor(editor))}
        >
          <BookOpen size={18} />
        </button>
      ) : null}

      {showTable ? (
        <button
          type="button"
          className="toolbar__button"
          aria-label="Inserir tabela"
          title="Inserir tabela"
          onClick={() =>
            editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
          }
        >
          <Table2 size={18} />
        </button>
      ) : null}

      {showFindGroup ? <span className="toolbar__separator" aria-hidden="true" /> : null}

      {showFind ? (
        <button
          type="button"
          className="toolbar__button"
          aria-label="Localizar e substituir"
          title="Localizar e substituir (Ctrl+F / Ctrl+H)"
          onClick={() => onOpenFind('find')}
        >
          <Search size={18} />
        </button>
      ) : null}
      {showShortcuts ? (
        <button
          type="button"
          className="toolbar__button"
          aria-label="Atalhos de teclado"
          title="Atalhos de teclado (Ctrl+/)"
          onClick={() => setShortcutsOpen(true)}
        >
          <Keyboard size={18} />
        </button>
      ) : null}

      {hidden.size > 0 ? (
        <>
          <span className="toolbar__separator" aria-hidden="true" />
          <Popover
            align="end"
            ariaLabel="Mais ferramentas"
            trigger={(props) => (
              <button
                type="button"
                className="toolbar__button"
                aria-label="Mais ferramentas"
                title="Mais ferramentas"
                {...props}
              >
                <MoreHorizontal size={18} />
              </button>
            )}
          >
            {(close) => (
              <Menu label="Mais ferramentas">
                {!showPending ? (
                  <MenuItem
                    icon={<Flag size={16} />}
                    checked={state.pending}
                    onSelect={() => {
                      editor.chain().focus().toggleMark('pending').run();
                      close();
                    }}
                  >
                    Marcar como pendente
                  </MenuItem>
                ) : null}
                {!showLink ? (
                  <MenuItem
                    icon={<Link2 size={16} />}
                    onSelect={() => {
                      openLinkDialog();
                      close();
                    }}
                  >
                    Inserir link
                  </MenuItem>
                ) : null}
                {!showCrossRef ? (
                  <MenuItem
                    icon={<BookOpen size={16} />}
                    onSelect={() => {
                      openPicker('crossref', selectionAnchor(editor));
                      close();
                    }}
                  >
                    Referência cruzada
                  </MenuItem>
                ) : null}
                {!showTable ? (
                  <MenuItem
                    icon={<Table2 size={16} />}
                    onSelect={() => {
                      editor
                        .chain()
                        .focus()
                        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                        .run();
                      close();
                    }}
                  >
                    Inserir tabela
                  </MenuItem>
                ) : null}
                {!showFind ? (
                  <MenuItem
                    icon={<Search size={16} />}
                    onSelect={() => {
                      onOpenFind('find');
                      close();
                    }}
                  >
                    Localizar e substituir
                  </MenuItem>
                ) : null}
                {!showShortcuts ? (
                  <MenuItem
                    icon={<Keyboard size={16} />}
                    onSelect={() => {
                      setShortcutsOpen(true);
                      close();
                    }}
                  >
                    Atalhos de teclado
                  </MenuItem>
                ) : null}
              </Menu>
            )}
          </Popover>
        </>
      ) : null}

      <EquationDialog
        open={equationOpen}
        mode="insert"
        onClose={() => setEquationOpen(false)}
        onSubmit={(value: EquationValue) => {
          insertEquation(editor, value);
          setEquationOpen(false);
        }}
      />

      <Dialog
        open={linkOpen}
        onClose={() => setLinkOpen(false)}
        title="Link"
        size="sm"
        footer={
          <>
            <button
              type="button"
              className="btn btn--ghost btn--md"
              onClick={() => {
                editor.chain().focus().extendMarkRange('link').unsetLink().run();
                setLinkOpen(false);
              }}
            >
              Remover link
            </button>
            <span className="toolbar__spacer" />
            <button type="button" className="btn btn--ghost btn--md" onClick={() => setLinkOpen(false)}>
              Cancelar
            </button>
            <button type="button" className="btn btn--primary btn--md" onClick={applyLink}>
              Aplicar
            </button>
          </>
        }
      >
        <TextField
          label="Endereço do link"
          placeholder="https://exemplo.com"
          value={linkHref}
          onChange={(event) => setLinkHref(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') applyLink();
          }}
        />
      </Dialog>
    </div>
  );
}
