import type { ChapterKind, ChapterSummary } from '@acadoc/shared';
import { GripVertical } from 'lucide-react';
import { Select, Toggle } from '../../ui';
import { KIND_LABELS, KIND_ORDER, type ChapterGroup } from './chapters';

export const KIND_OPTIONS = KIND_ORDER.map((kind) => ({ value: kind, label: KIND_LABELS[kind] }));

export interface FilesPanelProps {
  groups: Array<ChapterGroup & { chapters: ChapterSummary[] }>;
  /** Total de capítulos do projeto (para o estado vazio). */
  total: number;
  kinds: Record<string, ChapterKind>;
  included: Record<string, boolean>;
  draggingId: string | null;
  onChangeKind: (chapterId: string, kind: ChapterKind) => void;
  onToggleIncluded: (chapterId: string, value: boolean) => void;
  onDragStart: (chapterId: string) => void;
  onDragEnd: () => void;
  onDropOn: (chapterId: string) => void;
}

/**
 * Aba "Arquivos": ordem, inclusão no PDF e tipo de cada documento.
 * Os itens aparecem agrupados em capítulos, apêndices e anexos.
 */
export function FilesPanel({
  groups,
  total,
  kinds,
  included,
  draggingId,
  onChangeKind,
  onToggleIncluded,
  onDragStart,
  onDragEnd,
  onDropOn,
}: FilesPanelProps) {
  if (total === 0) {
    return <p className="empty-note">Nenhum documento no projeto.</p>;
  }

  return (
    <div className="settings-stack">
      <p className="settings-note">
        Arraste para mudar a ordem dos capítulos no PDF, escolha o tipo de cada documento e quais
        entram na compilação. Apêndices e anexos aparecem depois dos capítulos.
      </p>

      {groups.map((group) => {
        if (group.chapters.length === 0) return null;
        return (
          <section className="settings-group" key={group.kind} aria-label={group.label}>
            <h3 className="settings-group__title">
              {group.label}
              <span className="settings-group__count">{group.chapters.length}</span>
            </h3>
            <ul className="settings-files" aria-label={`${group.label} do documento`}>
              {group.chapters.map((chapter) => (
                <li
                  key={chapter.id}
                  className={[
                    'settings-files__item',
                    draggingId === chapter.id ? 'settings-files__item--dragging' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  draggable
                  onDragStart={(event) => {
                    onDragStart(chapter.id);
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', chapter.id);
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    onDropOn(chapter.id);
                  }}
                  onDragEnd={onDragEnd}
                >
                  <GripVertical size={16} className="settings-files__grip" aria-hidden="true" />
                  <span className="settings-files__name">{chapter.title}</span>
                  <Select
                    label="Tipo"
                    aria-label={`Tipo de ${chapter.title}`}
                    className="settings-files__kind"
                    value={kinds[chapter.id] ?? chapter.kind}
                    options={KIND_OPTIONS}
                    onChange={(event) =>
                      onChangeKind(chapter.id, event.target.value as ChapterKind)
                    }
                  />
                  <Toggle
                    label="Incluir no PDF"
                    checked={included[chapter.id] ?? chapter.included}
                    onChange={(value) => onToggleIncluded(chapter.id, value)}
                  />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
