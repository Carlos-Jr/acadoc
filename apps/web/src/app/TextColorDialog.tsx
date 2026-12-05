/**
 * Cor do texto e realce.
 *
 * A barra de ferramentas deixou de mostrar os dois seletores (regra 4 de
 * docs/UX-PRINCIPIOS.md), mas as ações continuam disponíveis pela paleta de
 * comandos. O diálogo é montado uma vez no aplicativo e abre pelo evento
 * `editmytex:open-text-color`, disparado pelos comandos de aplicação.
 */
import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/core';
import { Dialog } from '../ui';
import { t } from '@editmytex/shared';

const TEXT_COLORS = [
  { value: '#1b1b23', label: t('Preto') },
  { value: '#6b6b7b', label: t('Cinza') },
  { value: '#c0392b', label: t('Vermelho') },
  { value: '#c97a1a', label: t('Laranja') },
  { value: '#2f8f5b', label: t('Verde') },
  { value: '#2f6fdb', label: t('Azul') },
  { value: '#5b4bdb', label: t('Roxo') },
  { value: '#b34b8e', label: t('Rosa') },
];

const HIGHLIGHT_COLORS = [
  { value: '#fef08a', label: t('Amarelo') },
  { value: '#bbf7d0', label: t('Verde') },
  { value: '#bfdbfe', label: t('Azul') },
  { value: '#fecdd3', label: t('Rosa') },
  { value: '#e9d5ff', label: t('Lilás') },
  { value: '#fed7aa', label: t('Laranja') },
];

export const TEXT_COLOR_EVENT = 'editmytex:open-text-color';

export type TextColorMode = 'color' | 'highlight';

interface Request {
  mode: TextColorMode;
  editor: Editor | null;
}

export function TextColorDialog() {
  const [request, setRequest] = useState<Request | null>(null);

  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<Partial<Request>>).detail;
      if (!detail?.mode) return;
      setRequest({ mode: detail.mode, editor: detail.editor ?? null });
    };
    window.addEventListener(TEXT_COLOR_EVENT, onOpen);
    return () => window.removeEventListener(TEXT_COLOR_EVENT, onOpen);
  }, []);

  const close = () => setRequest(null);

  const apply = (value: string | null) => {
    const editor = request?.editor;
    if (editor && !editor.isDestroyed) {
      if (request.mode === 'color') {
        if (value) editor.chain().focus().setColor(value).run();
        else editor.chain().focus().unsetColor().run();
      } else if (value) {
        editor.chain().focus().setHighlight({ color: value }).run();
      } else {
        editor.chain().focus().unsetHighlight().run();
      }
    }
    close();
  };

  const colors = request?.mode === 'color' ? TEXT_COLORS : HIGHLIGHT_COLORS;

  return (
    <Dialog
      open={request !== null}
      onClose={close}
      title={request?.mode === 'color' ? t('Cor do texto') : t('Realce')}
      size="sm"
      footer={
        <button type="button" className="btn btn--ghost btn--md" onClick={() => apply(null)}>
          {request?.mode === 'color' ? t('Remover cor') : t('Remover realce')}
        </button>
      }
    >
      <div className="color-palette" role="group" aria-label={t('Cores')}>
        {colors.map((color) => (
          <button
            key={color.value}
            type="button"
            className="color-palette__swatch"
            style={{ background: color.value }}
            aria-label={color.label}
            title={color.label}
            onClick={() => apply(color.value)}
          />
        ))}
      </div>
    </Dialog>
  );
}
