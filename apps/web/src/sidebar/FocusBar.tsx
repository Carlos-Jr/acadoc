import { useEffect, useState } from 'react';
import { AlignCenter, ArrowLeft } from 'lucide-react';
import { useProjectData } from '../editor/projectStore';
import { countDocumentWords } from './wordCount';
import { useUiStore } from './uiStore';
import { intlLocale, t } from '@editmytex/shared';

export interface FocusBarProps {
  /** Capítulo aberto (para ler o conteúdo vivo enquanto o usuário digita). */
  chapterId: string | null;
  /** Palavras do capítulo salvo (usado quando não há edição em andamento). */
  words: number;
  onExit: () => void;
}

const numberFormatter = new Intl.NumberFormat(intlLocale());

/**
 * Elementos fixos do modo foco: sair, centralizar a linha atual e contador de
 * palavras. Ficam discretos enquanto o usuário digita e voltam ao normal ao
 * mover o mouse. O botão de sair está sempre no DOM.
 *
 * A contagem ao vivo é assinada aqui (e não na página) para que digitar não
 * reprocesse os painéis da barra lateral.
 */
export function FocusBar({ chapterId, words, onExit }: FocusBarProps) {
  const focusMode = useUiStore((state) => state.focusMode);
  const typewriter = useUiStore((state) => state.typewriter);
  const setTypewriter = useUiStore((state) => state.setTypewriter);
  const [typing, setTyping] = useState(false);

  const liveContent = useProjectData((state) =>
    state.liveChapter && state.liveChapter.chapterId === chapterId
      ? state.liveChapter.content
      : null,
  );

  const total = focusMode && liveContent ? countDocumentWords(liveContent) : words;

  useEffect(() => {
    if (!focusMode) {
      setTyping(false);
      return;
    }
    const onKeyDown = () => setTyping(true);
    const onPointerMove = () => setTyping(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousemove', onPointerMove);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousemove', onPointerMove);
    };
  }, [focusMode]);

  const dimmed = typing ? ' focus-bar__control--dimmed' : '';

  return (
    <div className="focus-bar" data-active={focusMode ? 'true' : 'false'} aria-hidden={!focusMode}>
      <div className="focus-bar__top">
        <button
          type="button"
          className={`focus-bar__exit${dimmed}`}
          aria-label={t('Sair do modo foco')}
          title={t('Sair do modo foco (Esc)')}
          tabIndex={focusMode ? 0 : -1}
          onClick={onExit}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          {t('Sair do modo foco')}
        </button>
        <button
          type="button"
          className={`focus-bar__toggle${dimmed}`}
          aria-label={t('Manter a linha atual no centro')}
          title={t('Manter a linha atual no centro')}
          aria-pressed={typewriter}
          tabIndex={focusMode ? 0 : -1}
          onClick={() => setTypewriter(!typewriter)}
        >
          <AlignCenter size={16} aria-hidden="true" />
        </button>
      </div>

      <p className={`focus-bar__words${dimmed}`} role="status">
        {numberFormatter.format(total)} {total === 1 ? t('palavra') : t('palavras')}
      </p>
    </div>
  );
}
