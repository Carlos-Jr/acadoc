import { Fragment, useRef, useState } from 'react';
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
  Highlighter,
  Image,
  Images,
  Italic,
  Link2,
  List,
  ListOrdered,
  Palette,
  Quote,
  Sigma,
  Strikethrough,
  Table2,
  Underline,
} from 'lucide-react';
import { errorMessage } from '../api/client';
import { useUploadImage } from '../api/hooks';
import { CitationDialog, type CitationValue } from '../dialogs/CitationDialog';
import { CrossRefDialog, type CrossRefValue } from '../dialogs/CrossRefDialog';
import { EquationDialog, type EquationValue } from '../dialogs/EquationDialog';
import { useProjectData } from './projectStore';
import {
  kindLabel,
  referenceSnippet,
  referenceTargets,
  type NumberedItem,
} from './numbering';
import { insertCitation, insertCrossRef, insertEquation, insertFigure } from './insert';
import { Dialog, Menu, MenuItem, MenuSeparator, Popover, TextField, useToast } from '../ui';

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
}

export function Toolbar({ editor }: ToolbarProps) {
  const projectId = useProjectData((state) => state.projectId);
  const entries = useProjectData((state) => state.bibliography);
  const citationStyle = useProjectData((state) => state.citationStyle);
  const citationNumbers = useProjectData((state) => state.citationNumbers);
  const numbering = useProjectData((state) => state.numbering);
  const upload = useUploadImage(projectId ?? '');
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [equationOpen, setEquationOpen] = useState(false);
  const [citationOpen, setCitationOpen] = useState(false);
  const [crossRefOpen, setCrossRefOpen] = useState(false);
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

  const targets = referenceTargets(numbering);
  const targetGroups = (
    [
      ['figure', targets.filter((item) => item.kind === 'figure')],
      ['table', targets.filter((item) => item.kind === 'table')],
      ['equation', targets.filter((item) => item.kind === 'equation')],
    ] as Array<[NumberedItem['kind'], NumberedItem[]]>
  ).filter(([, items]) => items.length > 0);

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
    <div className="toolbar" role="toolbar" aria-label="Formatação do texto">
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
        onClick={() => setCitationOpen(true)}
      >
        <Quote size={18} />
      </button>

      <button
        type="button"
        className={['toolbar__button', state.link ? 'toolbar__button--active' : ''].join(' ')}
        aria-label="Inserir link"
        title="Inserir link"
        onClick={openLinkDialog}
      >
        <Link2 size={18} />
      </button>

      <Popover
        ariaLabel="Referência cruzada"
        trigger={(props) => (
          <button
            type="button"
            className="toolbar__button toolbar__button--split"
            aria-label="Referência cruzada"
            title="Referência cruzada"
            {...props}
          >
            <BookOpen size={18} />
            <ChevronDown size={12} />
          </button>
        )}
      >
        {(close) => (
          <Menu label="Referência cruzada" className="reference-menu">
            {targetGroups.length === 0 ? (
              <MenuItem disabled onSelect={() => undefined}>
                Nenhum elemento com rótulo
              </MenuItem>
            ) : (
              targetGroups.map(([kind, items]) => (
                <Fragment key={kind}>
                  <div className="menu__group-label">{kindLabel(kind)}</div>
                  {items.map((item) => (
                    <MenuItem
                      key={item.label}
                      icon={
                        kind === 'figure' ? (
                          <Images size={16} />
                        ) : kind === 'table' ? (
                          <Table2 size={16} />
                        ) : (
                          <Sigma size={16} />
                        )
                      }
                      onSelect={() => {
                        insertCrossRef(editor, item.label);
                        close();
                      }}
                    >
                      {referenceSnippet(item, 48)}
                    </MenuItem>
                  ))}
                </Fragment>
              ))
            )}
            <MenuSeparator />
            <MenuItem
              icon={<BookOpen size={16} />}
              onSelect={() => {
                close();
                setCrossRefOpen(true);
              }}
            >
              Escolher outro rótulo…
            </MenuItem>
          </Menu>
        )}
      </Popover>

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

      <EquationDialog
        open={equationOpen}
        mode="insert"
        onClose={() => setEquationOpen(false)}
        onSubmit={(value: EquationValue) => {
          insertEquation(editor, value);
          setEquationOpen(false);
        }}
      />

      <CitationDialog
        open={citationOpen}
        mode="insert"
        entries={entries}
        citationStyle={citationStyle}
        citationNumbers={citationNumbers}
        onClose={() => setCitationOpen(false)}
        onSubmit={(value: CitationValue) => {
          insertCitation(editor, value);
          setCitationOpen(false);
        }}
      />

      <CrossRefDialog
        open={crossRefOpen}
        mode="insert"
        numbering={numbering}
        onClose={() => setCrossRefOpen(false)}
        onSubmit={(value: CrossRefValue) => {
          insertCrossRef(editor, value.target);
          setCrossRefOpen(false);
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
