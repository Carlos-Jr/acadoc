import { useCallback, useRef, useState, type PointerEvent } from 'react';
import type { BibEntry } from '@editmytex/shared';
import { ArrowUpRight, Quote, X } from 'lucide-react';
import { bibAttachmentUrl } from '../api/bibliography';
import { citationLabel } from '../lib/citation';
import { IconButton } from '../ui';
import { requestInsert } from './events';
import { READER_MAX_WIDTH, READER_MIN_WIDTH, clampReaderWidth, useUiStore } from './uiStore';
import { t } from '@editmytex/shared';

export interface ReferenceReaderProps {
  projectId: string;
  entry: BibEntry;
  onClose: () => void;
}

/** Leitor do PDF anexado, à direita do editor. */
export function ReferenceReader({ projectId, entry, onClose }: ReferenceReaderProps) {
  const readerWidth = useUiStore((state) => state.readerWidth);
  const setReaderWidth = useUiStore((state) => state.setReaderWidth);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      event.preventDefault();
      const startWidth = readerWidth;
      dragRef.current = { startX: event.clientX, startWidth };
      setDragWidth(startWidth);

      const onMove = (moveEvent: globalThis.PointerEvent) => {
        const current = dragRef.current;
        if (!current) return;
        setDragWidth(
          clampReaderWidth(current.startWidth - (moveEvent.clientX - current.startX)),
        );
      };
      const onUp = (upEvent: globalThis.PointerEvent) => {
        const current = dragRef.current;
        dragRef.current = null;
        setDragWidth(null);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (!current) return;
        setReaderWidth(current.startWidth - (upEvent.clientX - current.startX));
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [readerWidth, setReaderWidth],
  );

  const width = dragWidth ?? readerWidth;
  const url = bibAttachmentUrl(projectId, entry.id);

  return (
    <aside
      className="reader"
      aria-label={t('Leitor da referência {0}', { 0: citationLabel(entry) })}
      style={{ width, flexBasis: width }}
    >
      <div
        className="reader__resizer"
        role="separator"
        aria-orientation="vertical"
        aria-label={t('Redimensionar leitor')}
        aria-valuemin={READER_MIN_WIDTH}
        aria-valuemax={READER_MAX_WIDTH}
        aria-valuenow={Math.round(width)}
        tabIndex={0}
        onPointerDown={handlePointerDown}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft') {
            event.preventDefault();
            setReaderWidth(readerWidth + 16);
          } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            setReaderWidth(readerWidth - 16);
          }
        }}
      />

      <header className="reader__header">
        <div className="reader__heading">
          <span className="reader__label">{citationLabel(entry)}</span>
          <span className="reader__title" title={entry.fields.title}>
            {entry.fields.title ?? entry.key}
          </span>
        </div>
        <IconButton label={t('Fechar leitor')} size="sm" onClick={onClose}>
          <X size={17} />
        </IconButton>
      </header>

      <div className="reader__actions">
        <button
          type="button"
          className="reader__cite"
          onClick={() =>
            requestInsert({
              type: 'citation',
              attrs: { keys: [entry.key], mode: 'parenthetical', locator: null },
            })
          }
        >
          <Quote size={15} aria-hidden="true" />
          {t('Citar esta referência')}
        </button>
        <a className="reader__open" href={url} target="_blank" rel="noreferrer">
          <ArrowUpRight size={15} aria-hidden="true" />
          {t('Abrir em nova aba')}
        </a>
      </div>

      {entry.attachment ? (
        <iframe className="reader__frame" src={url} title={t('PDF de {0}', { 0: citationLabel(entry) })} />
      ) : (
        <p className="panel-empty">{t('Esta referência não tem PDF anexado.')}</p>
      )}
    </aside>
  );
}
