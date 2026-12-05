/**
 * Painéis de escrita (notas do capítulo, frases acadêmicas e estatísticas).
 *
 * Os componentes são implementados no módulo de escrita; aqui eles são
 * resolvidos em tempo de execução para que este arquivo compile e funcione com
 * ou sem cada um deles. Contrato: export nomeado em `../writing/index` com props
 * `{ projectId: string; chapterId: string | null }`.
 */
import type { ComponentType, ReactNode } from 'react';
import * as writing from '../writing/index';
import { t } from '@editmytex/shared';

export interface WritingPanelProps {
  projectId: string;
  chapterId: string | null;
}

type WritingComponent = ComponentType<WritingPanelProps>;

function resolve(name: string): WritingComponent | null {
  const candidate = (writing as unknown as Record<string, unknown>)[name];
  if (typeof candidate === 'function') return candidate as WritingComponent;
  if (typeof candidate === 'object' && candidate !== null) return candidate as WritingComponent;
  return null;
}

function Placeholder({ title, description }: { title: string; description: ReactNode }) {
  return (
    <div className="panel-placeholder" role="status">
      <p className="panel-placeholder__title">{title}</p>
      <p className="panel-placeholder__text">{description}</p>
    </div>
  );
}

function WritingSlot({
  name,
  title,
  description,
  props,
  requiresChapter = false,
}: {
  name: string;
  title: string;
  description: ReactNode;
  props: WritingPanelProps;
  requiresChapter?: boolean;
}) {
  if (requiresChapter && !props.chapterId) {
    return (
      <Placeholder
        title={title}
        description={t('Abra um capítulo para ver esta seção.')}
      />
    );
  }

  const Component = resolve(name);
  if (!Component) {
    return <Placeholder title={title} description={description} />;
  }
  return <Component {...props} />;
}

/** Notas privadas do autor sobre o capítulo aberto. */
export function NotesPanel(props: WritingPanelProps) {
  return (
    <WritingSlot
      name="ChapterNotesPanel"
      title={t('Notas do capítulo')}
      description={t('As notas ficam aqui, junto do texto, e nunca vão para o PDF.')}
      requiresChapter
      props={props}
    />
  );
}

/** Banco de frases acadêmicas. */
export function PhrasesPanel(props: WritingPanelProps) {
  return (
    <WritingSlot
      name="PhrasebankPanel"
      title={t('Frases acadêmicas')}
      description={t('Frases prontas para conectar ideias, resumir e concluir parágrafos.')}
      requiresChapter
      props={props}
    />
  );
}

/** Estatísticas de escrita. */
export function StatsPanel(props: WritingPanelProps) {
  return (
    <WritingSlot
      name="StatsPanel"
      title={t('Estatísticas')}
      description={t('Palavras por dia, sequência de escrita e meta diária do projeto.')}
      props={props}
    />
  );
}
