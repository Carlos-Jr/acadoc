import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { NotebookPen } from 'lucide-react';
import './writing.css';
import { chaptersApi, errorMessage } from '../api/client';
import { TextArea } from '../ui';
import { t } from '@editmytex/shared';

export interface ChapterNotesPanelProps {
  projectId: string;
  chapterId: string;
  /** Tempo de espera antes de salvar automaticamente (ms). */
  autoSaveDelayMs?: number;
}

type NotesState = 'loading' | 'idle' | 'saving' | 'saved' | 'error';

/**
 * Notas privadas do capítulo: texto simples, salvamento automático com debounce
 * e contador de caracteres. As notas não entram no PDF.
 */
export function ChapterNotesPanel({
  projectId,
  chapterId,
  autoSaveDelayMs = 700,
}: ChapterNotesPanelProps) {
  const [value, setValue] = useState('');
  const [state, setState] = useState<NotesState>('loading');
  const [error, setError] = useState('');

  const savedRef = useRef('');
  const latestRef = useRef('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestRef = useRef(0);

  useEffect(() => {
    let active = true;
    setState('loading');
    setError('');

    chaptersApi
      .get(projectId, chapterId)
      .then(({ chapter }) => {
        if (!active) return;
        const notes = chapter.notes ?? '';
        setValue(notes);
        savedRef.current = notes;
        latestRef.current = notes;
        setState('idle');
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setState('error');
        setError(errorMessage(cause, t('Não foi possível carregar as notas.')));
      });

    return () => {
      active = false;
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      // Grava o que ficou pendente ao trocar de capítulo ou sair da página.
      const pending = latestRef.current;
      if (pending !== savedRef.current) {
        savedRef.current = pending;
        void chaptersApi
          .update(projectId, chapterId, { notes: pending })
          .catch(() => undefined);
      }
    };
  }, [projectId, chapterId]);

  const save = async (notes: string) => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setState('saving');
    setError('');
    try {
      await chaptersApi.update(projectId, chapterId, { notes });
      if (requestRef.current !== requestId) return;
      savedRef.current = notes;
      setState(latestRef.current === notes ? 'saved' : 'idle');
    } catch (cause) {
      if (requestRef.current !== requestId) return;
      setState('error');
      setError(errorMessage(cause, t('Não foi possível salvar as notas.')));
    }
  };

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const next = event.target.value;
    setValue(next);
    latestRef.current = next;

    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (next === savedRef.current) {
      setState((current) => (current === 'saving' ? current : 'idle'));
      return;
    }

    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      void save(next);
    }, autoSaveDelayMs);
    setState((current) => (current === 'saving' ? current : 'idle'));
  };

  const flush = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (latestRef.current !== savedRef.current) {
      void save(latestRef.current);
    }
  };

  const status =
    state === 'loading'
      ? t('Carregando notas…')
      : state === 'saving'
        ? t('Salvando…')
        : state === 'saved'
          ? t('Notas salvas.')
          : '';

  return (
    <section
      className="writing-panel chapter-notes"
      aria-label={t('Painel de notas do capítulo')}
      data-chapter-id={chapterId}
    >
      <header className="writing-panel__header">
        <h2 className="writing-panel__title">
          <NotebookPen size={18} aria-hidden="true" />
          {t('Notas')}
        </h2>
      </header>

      <TextArea
        className="chapter-notes__field"
        label={t('Notas do capítulo')}
        hint={t('As notas não vão para o PDF.')}
        rows={10}
        value={value}
        placeholder={t('Anote referências, ideias e pendências deste capítulo…')}
        disabled={state === 'loading'}
        onChange={handleChange}
        onBlur={flush}
      />

      <div className="chapter-notes__footer">
        <span className="chapter-notes__counter">
          {value.length} {value.length === 1 ? t('caractere') : t('caracteres')}
        </span>
        <span
          className={[
            'chapter-notes__status',
            state === 'error' ? 'chapter-notes__status--error' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          role="status"
          aria-live="polite"
        >
          {state === 'error' ? error : status}
        </span>
      </div>
    </section>
  );
}
