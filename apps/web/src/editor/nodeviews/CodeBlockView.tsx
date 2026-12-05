import { useEffect, useRef, useState } from 'react';
import type { NodeViewProps } from '@tiptap/react';
import { NodeViewContent, NodeViewWrapper, useEditorState } from '@tiptap/react';
import { Check, Copy, ListOrdered, MoreHorizontal, Trash2 } from 'lucide-react';
import { IconButton, Menu, MenuItem, Popover, Select } from '../../ui';
import {
  CODE_LANGUAGE_OPTIONS,
  codeLanguageOptionValue,
  normalizeCodeLanguage,
} from '../../lib/codeLanguages';
import { codeThemeClass } from '../../lib/codeThemes';
import { rememberCodeLanguage } from '../code/lastLanguage';
import { useProjectData } from '../projectStore';
import { selectionInsideNode } from '../selectionInside';
import { t } from '@editmytex/shared';

/** Quanto tempo o botão de copiar mostra a confirmação. */
const COPIED_FEEDBACK_MS = 1600;

/**
 * Bloco de código do editor.
 *
 * O cabeçalho (linguagem, numeração, cópia e menu) ocupa uma faixa própria
 * acima do código e só aparece com o cursor dentro do bloco ou com o mouse
 * sobre ele, para não disputar atenção com o texto. A faixa tem altura fixa:
 * mesmo invisível, ela reserva o espaço e nada se desloca quando aparece. Os
 * números de linha ficam numa calha fora do texto editável: não entram na
 * cópia nem no documento.
 */
export function CodeBlockView({
  node,
  updateAttributes,
  deleteNode,
  editor,
  getPos,
}: NodeViewProps) {
  const editable = editor.isEditable;
  const projectId = useProjectData((state) => state.projectId);
  const codeTheme = useProjectData((state) => state.codeTheme);
  const language = normalizeCodeLanguage(node.attrs.language);
  const lineNumbers = node.attrs.lineNumbers === true;
  const lineCount = node.textContent.split('\n').length;
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<number | null>(null);

  /* O foco do teclado fica no contenteditable raiz do ProseMirror, então o
     NodeView nunca casa com `:focus-within`: a faixa precisa seguir a seleção
     do editor para aparecer com o cursor dentro do bloco (inclusive no bloco
     recém-inserido) e sumir quando o cursor sai. */
  const cursorInside = useEditorState({
    editor,
    selector: ({ editor: current }) => selectionInsideNode(current.state, getPos()),
  });

  useEffect(
    () => () => {
      if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
    },
    [],
  );

  const changeLanguage = (value: string) => {
    const next = normalizeCodeLanguage(value);
    updateAttributes({ language: next });
    rememberCodeLanguage(projectId, next);
  };

  const copyCode = async () => {
    const text = node.textContent;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }
    setCopied(true);
    if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
    copiedTimer.current = window.setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
  };

  return (
    <NodeViewWrapper
      className={`code-node ${codeThemeClass(codeTheme)}${cursorInside ? ' code-node--active' : ''}`}
      data-language={language ?? undefined}
    >
      <div
        className="code-node__bar"
        role="toolbar"
        aria-label={t('Formatação do bloco de código')}
        contentEditable={false}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <Select
          className="code-node__language"
          label={t('Linguagem')}
          value={codeLanguageOptionValue(language)}
          disabled={!editable}
          onChange={(event) => changeLanguage(event.target.value)}
          options={[...CODE_LANGUAGE_OPTIONS]}
        />
        <div className="code-node__actions">
          <IconButton
            label={t('Numerar linhas')}
            size="sm"
            variant={lineNumbers ? 'soft' : 'ghost'}
            aria-pressed={lineNumbers}
            disabled={!editable}
            onClick={() => updateAttributes({ lineNumbers: !lineNumbers })}
          >
            <ListOrdered size={15} aria-hidden="true" />
          </IconButton>
          <IconButton
            label={copied ? t('Código copiado') : t('Copiar código')}
            size="sm"
            onClick={() => void copyCode()}
          >
            {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          </IconButton>
          {editable ? (
            <Popover
              align="end"
              ariaLabel={t('Opções do bloco de código')}
              trigger={(props) => (
                <IconButton label={t('Opções do bloco de código')} size="sm" {...props}>
                  <MoreHorizontal size={16} aria-hidden="true" />
                </IconButton>
              )}
            >
              {(close) => (
                <Menu label={t('Opções do bloco de código')}>
                  <MenuItem
                    icon={<Trash2 size={16} />}
                    danger
                    onSelect={() => {
                      close();
                      deleteNode();
                    }}
                  >
                    {t('Remover bloco')}
                  </MenuItem>
                </Menu>
              )}
            </Popover>
          ) : null}
        </div>
      </div>

      <div className="code-node__body">
        {lineNumbers ? (
          <div className="code-node__gutter" contentEditable={false} aria-hidden="true">
            {Array.from({ length: lineCount }, (_, index) => (
              <span key={index} data-line-number={index + 1}>
                {index + 1}
              </span>
            ))}
          </div>
        ) : null}
        <pre className="code-node__pre">
          <NodeViewContent<'code'> as="code" className="code-node__code" />
        </pre>
      </div>
    </NodeViewWrapper>
  );
}
