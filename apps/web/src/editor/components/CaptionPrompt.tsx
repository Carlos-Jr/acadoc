import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { t, DOCUMENT_TERMS } from '@editmytex/shared';
import { useEditorMenu } from '../menus/editorMenuStore';
import { FloatingMenu } from '../menus/FloatingMenu';
import { documentRect } from '../menus/anchor';
import { useProjectData } from '../projectStore';

/**
 * Pede a legenda logo depois de inserir uma tabela (por exemplo ao colar dados
 * do Excel). A figura usa o mesmo campo quando inserida sem legenda pronta.
 */
export function CaptionPrompt({ editor }: { editor: Editor }) {
  const prompt = useEditorMenu((state) => state.captionPrompt);
  const setPrompt = useEditorMenu((state) => state.setCaptionPrompt);
  const language = useProjectData((state) => state.language);
  const [caption, setCaption] = useState('');
  const terms = DOCUMENT_TERMS[language];

  useEffect(() => {
    setCaption('');
  }, [prompt]);

  if (!prompt) return null;

  const label = prompt.kind === 'table' ? terms.table : terms.figure;
  const anchor = () => documentRect(editor, prompt.pos);

  const submit = () => {
    const value = caption.trim();
    try {
      const chain = editor.chain().focus().setNodeSelection(prompt.pos);
      if (value) {
        chain.updateAttributes(prompt.kind, { caption: value }).run();
      } else {
        chain.run();
      }
    } catch {
      // O nó pode ter sido removido enquanto o campo estava aberto.
    }
    setPrompt(null);
  };

  return (
    <FloatingMenu
      anchor={anchor}
      role="dialog"
      ariaLabel={t('Legenda da {0}', { 0: label.toLowerCase() })}
      className="caption-prompt"
      minWidth={320}
      scrollTarget={editor.view.dom}
      onClose={() => setPrompt(null)}
    >
      <div className="caption-prompt__header">
        {label}{t(': qual é a legenda?')}
      </div>
      <input
        type="text"
        className="caption-prompt__input"
        aria-label={t('Legenda da {0}', { 0: label.toLowerCase() })}
        placeholder={`${label} 1. …`}
        autoFocus
        value={caption}
        onChange={(event) => setCaption(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            submit();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            setPrompt(null);
          }
        }}
      />
      <div className="caption-prompt__actions">
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setPrompt(null)}>
          {t('Agora não')}
        </button>
        <button type="button" className="btn btn--primary btn--sm" onClick={submit}>
          {t('Salvar legenda')}
        </button>
      </div>
    </FloatingMenu>
  );
}
