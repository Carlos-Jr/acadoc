import type { ReactNode } from 'react';
import {
  ALargeSmall,
  BookOpen,
  ChartColumn,
  Focus,
  History,
  Images,
  ListTree,
  MessageSquare,
  Quote,
  StickyNote,
  FileText,
} from 'lucide-react';
import { isPanelVisible, useUiStore, type PanelId } from './uiStore';

export interface RailShortcut {
  /** Texto exibido na dica de ferramenta, ex.: "Ctrl+Shift+F". */
  hint: string;
}

interface RailEntry {
  id: PanelId;
  label: string;
  icon: ReactNode;
  hint?: string;
}

const ENTRIES: RailEntry[] = [
  { id: 'documents', label: 'Documentos', icon: <FileText size={19} /> },
  { id: 'outline', label: 'Estrutura', icon: <ListTree size={19} /> },
  { id: 'images', label: 'Imagens', icon: <Images size={19} /> },
  { id: 'bibliography', label: 'Bibliografia', icon: <BookOpen size={19} /> },
  { id: 'acronyms', label: 'Siglas', icon: <ALargeSmall size={19} /> },
  { id: 'comments', label: 'Comentários', icon: <MessageSquare size={19} /> },
  { id: 'notes', label: 'Notas do capítulo', icon: <StickyNote size={19} /> },
  { id: 'phrases', label: 'Frases acadêmicas', icon: <Quote size={19} /> },
  { id: 'stats', label: 'Estatísticas', icon: <ChartColumn size={19} /> },
];

export interface PanelRailProps {
  /** Contadores por painel (capítulos, imagens, referências, siglas…). */
  counters?: Partial<Record<PanelId, number>>;
  /** Comentários ainda abertos, mostrados no ícone. */
  openComments?: number;
  /** Abre a linha do tempo do projeto. */
  onOpenHistory: () => void;
}

function tooltip(label: string, hint?: string): string {
  return hint ? `${label} (${hint})` : label;
}

function Badge({ value }: { value: number }) {
  if (!Number.isFinite(value) || value <= 0) return null;
  return (
    <span className="rail__badge" aria-hidden="true">
      {value > 99 ? '99+' : value}
    </span>
  );
}

/** Trilho vertical de ícones: abre e recolhe os painéis laterais. */
export function PanelRail({ counters = {}, openComments = 0, onOpenHistory }: PanelRailProps) {
  const activePanel = useUiStore((state) => state.activePanel);
  const collapsed = useUiStore((state) => state.collapsed);
  const togglePanel = useUiStore((state) => state.togglePanel);
  const focusMode = useUiStore((state) => state.focusMode);
  const toggleFocusMode = useUiStore((state) => state.toggleFocusMode);
  const visible = isPanelVisible({ activePanel, collapsed });

  return (
    <nav className="rail" aria-label="Painéis do projeto">
      <ul className="rail__list">
        {ENTRIES.map((entry) => {
          const active = activePanel === entry.id && visible;
          const count = entry.id === 'comments' ? openComments : (counters[entry.id] ?? 0);
          const label = tooltip(entry.label, entry.hint);
          const ariaLabel = count > 0 ? `${label} (${count})` : label;
          return (
            <li key={entry.id}>
              <button
                type="button"
                className={['rail__button', active ? 'rail__button--active' : ''].filter(Boolean).join(' ')}
                aria-label={ariaLabel}
                title={label}
                aria-pressed={active}
                onClick={() => togglePanel(entry.id)}
              >
                {entry.icon}
                <Badge value={count} />
              </button>
            </li>
          );
        })}
      </ul>

      <div className="rail__bottom">
        <button
          type="button"
          className="rail__button"
          aria-label="Histórico do projeto"
          title="Histórico do projeto"
          onClick={onOpenHistory}
        >
          <History size={19} />
        </button>
        <button
          type="button"
          className={['rail__button', focusMode ? 'rail__button--active' : ''].filter(Boolean).join(' ')}
          aria-label="Modo foco (Ctrl+Shift+F)"
          title="Modo foco (Ctrl+Shift+F)"
          aria-pressed={focusMode}
          onClick={toggleFocusMode}
        >
          <Focus size={19} />
        </button>
      </div>
    </nav>
  );
}
