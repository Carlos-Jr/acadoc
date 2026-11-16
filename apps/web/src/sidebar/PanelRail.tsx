import type { ReactNode } from 'react';
import {
  FileText,
  Focus,
  History,
  Library,
  ListChecks,
  ListTree,
  MessageSquare,
  PenLine,
  Sparkles,
} from 'lucide-react';
import { isPanelVisible, useUiStore, type PanelId } from './uiStore';

interface RailEntry {
  id: PanelId;
  label: string;
  icon: ReactNode;
  /** Dica de ferramenta (descrição curta do que o painel reúne). */
  hint?: string;
}

/**
 * Um assunto por painel (docs/UX-PRINCIPIOS.md, regra 4). Recursos e Escrita
 * abrem abas internas; contagens de conteúdo ficam dentro dos painéis.
 *
 * Novos painéis entram aqui: basta acrescentar uma entrada com um id de
 * `PanelId`. O Histórico e o modo foco ficam no pé do trilho. O Assistente só
 * aparece quando o recurso está habilitado e o papel permite escrever.
 */
const ENTRIES: RailEntry[] = [
  { id: 'documents', label: 'Documentos', icon: <FileText size={19} /> },
  { id: 'structure', label: 'Estrutura', icon: <ListTree size={19} /> },
  {
    id: 'resources',
    label: 'Recursos',
    icon: <Library size={19} />,
    hint: 'Imagens, referências e siglas',
  },
  { id: 'comments', label: 'Comentários', icon: <MessageSquare size={19} /> },
  {
    id: 'assistant',
    label: 'Assistente',
    icon: <Sparkles size={19} />,
    hint: 'Chat com ferramentas no capítulo aberto',
  },
  {
    id: 'review',
    label: 'Verificar',
    icon: <ListChecks size={19} />,
    hint: 'Problemas do documento',
  },
  {
    id: 'writing',
    label: 'Escrita',
    icon: <PenLine size={19} />,
    hint: 'Notas, frases e estatísticas',
  },
];

export interface PanelRailProps {
  /** Comentários ainda abertos: único selo de atenção do trilho. */
  openComments?: number;
  /** Abre a linha do tempo do projeto. */
  onOpenHistory: () => void;
  /** Mostra o painel Assistente (habilitado no servidor e papel de escrita). */
  showAssistant?: boolean;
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
export function PanelRail({
  openComments = 0,
  onOpenHistory,
  showAssistant = false,
}: PanelRailProps) {
  const activePanel = useUiStore((state) => state.activePanel);
  const collapsed = useUiStore((state) => state.collapsed);
  const togglePanel = useUiStore((state) => state.togglePanel);
  const closePanel = useUiStore((state) => state.closePanel);
  const focusMode = useUiStore((state) => state.focusMode);
  const toggleFocusMode = useUiStore((state) => state.toggleFocusMode);
  const visible = isPanelVisible({ activePanel, collapsed });
  const historyActive = activePanel === 'history' && visible;
  const entries = showAssistant
    ? ENTRIES
    : ENTRIES.filter((entry) => entry.id !== 'assistant');

  return (
    <nav className="rail" aria-label="Painéis do projeto">
      <div className="rail__list">
        {entries.map((entry) => {
          const active = activePanel === entry.id && visible;
          // Nada de selo de contagem: o trilho só sinaliza o que pede ação
          // (comentários abertos). As contagens vivem dentro dos painéis.
          const count = entry.id === 'comments' ? openComments : 0;
          const label = tooltip(entry.label, entry.hint);
          const ariaLabel = count > 0 ? `${label} (${count})` : label;
          return (
            <button
              key={entry.id}
              type="button"
              className={['rail__button', active ? 'rail__button--active' : ''].filter(Boolean).join(' ')}
              aria-label={ariaLabel}
              aria-pressed={active}
              title={label}
              onClick={() => togglePanel(entry.id)}
            >
              {entry.icon}
              <Badge value={count} />
            </button>
          );
        })}
      </div>

      <div className="rail__bottom">
        <button
          type="button"
          className={['rail__button', historyActive ? 'rail__button--active' : '']
            .filter(Boolean)
            .join(' ')}
          aria-label="Histórico do projeto"
          aria-pressed={historyActive}
          title="Histórico do projeto (Ctrl+Alt+H)"
          onClick={() => (historyActive ? closePanel() : onOpenHistory())}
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
