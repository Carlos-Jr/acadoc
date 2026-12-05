/**
 * "Enviar junto": que parte do documento vai com cada pedido ao Assistente.
 *
 * Nada (padrão), o documento inteiro, um capítulo ou só uma seção — com as
 * subseções. À parte, o último erro de geração do PDF. A escolha fica na
 * conversa do projeto até o usuário mudar.
 */
import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import {
  t,
  chapterSections,
  type AssistantAttachmentScope,
  type ChapterContent,
  type ChapterSummary,
} from '@editmytex/shared';
import { Paperclip } from 'lucide-react';

import { chaptersApi } from '../../api/client';
import { useChapters } from '../../api/hooks';
import { queryKeys } from '../../api/keys';
import { useProjectData } from '../../editor/projectStore';
import {
  EMPTY_CHAT_SESSION,
  setChatAttachCompileError,
  setChatAttachment,
  useAssistantChatStore,
} from './store';

export interface AttachmentOption {
  value: string;
  label: string;
  scope: AssistantAttachmentScope;
}

export interface AttachmentGroup {
  label: string;
  options: AttachmentOption[];
}

/** Valor do `<select>` para um escopo. */
export function attachmentValue(scope: AssistantAttachmentScope | null): string {
  if (!scope) return '';
  if (scope.kind === 'document') return 'document';
  if (scope.kind === 'chapter') return `chapter:${scope.chapterId}`;
  return `section:${scope.chapterId}:${scope.index}`;
}

const KIND_LABEL: Record<ChapterSummary['kind'], string> = {
  chapter: t('Capítulo'),
  appendix: t('Apêndice'),
  annex: t('Anexo'),
};

/** Um grupo por capítulo: o capítulo inteiro e cada seção, recuada pelo nível. */
export function buildAttachmentGroups(
  chapters: ChapterSummary[],
  contents: Map<string, ChapterContent>,
): AttachmentGroup[] {
  return chapters.map((chapter) => {
    const options: AttachmentOption[] = [
      {
        value: `chapter:${chapter.id}`,
        // Com o seletor fechado, o rótulo precisa dizer qual capítulo é.
        label: t('{title} ({0} inteiro)', { title: chapter.title, 0: (KIND_LABEL[chapter.kind] ?? t('Capítulo')).toLowerCase() }),
        scope: { kind: 'chapter', chapterId: chapter.id },
      },
    ];
    for (const section of chapterSections(contents.get(chapter.id))) {
      const indent = '  '.repeat(Math.max(0, section.level - 1));
      options.push({
        value: `section:${chapter.id}:${section.index}`,
        label: `${indent}${section.title || t('(título vazio)')}`,
        scope: {
          kind: 'section',
          chapterId: chapter.id,
          index: section.index,
          title: section.title,
        },
      });
    }
    return { label: chapter.title, options };
  });
}

export function AttachmentPicker({ projectId }: { projectId: string }) {
  const attach = useAssistantChatStore(
    (state) => (state.sessions[projectId] ?? EMPTY_CHAT_SESSION).attach,
  );
  const attachCompileError = useAssistantChatStore(
    (state) => (state.sessions[projectId] ?? EMPTY_CHAT_SESSION).attachCompileError,
  );
  const chaptersQuery = useChapters(projectId);
  const chapters = useMemo(() => chaptersQuery.data ?? [], [chaptersQuery.data]);
  const liveChapter = useProjectData((state) => state.liveChapter);

  // Mesmo cache da estrutura do documento: sem requisições repetidas.
  const results = useQueries({
    queries: chapters.map((chapter) => ({
      queryKey: queryKeys.chapter(projectId, chapter.id),
      queryFn: () => chaptersApi.get(projectId, chapter.id).then((result) => result.chapter),
    })),
  });
  const loadedKey = results.map((result) => result.dataUpdatedAt).join(',');

  const groups = useMemo(() => {
    const contents = new Map<string, ChapterContent>();
    chapters.forEach((chapter, index) => {
      // O capítulo aberto usa o texto vivo do editor.
      const content =
        liveChapter?.chapterId === chapter.id ? liveChapter.content : results[index]?.data?.content;
      if (content) contents.set(chapter.id, content);
    });
    return buildAttachmentGroups(chapters, contents);
    // `results` muda de identidade a cada render; `loadedKey` representa os dados.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapters, liveChapter, loadedKey]);

  const byValue = useMemo(() => {
    const map = new Map<string, AssistantAttachmentScope>();
    map.set('document', { kind: 'document' });
    for (const group of groups) {
      for (const option of group.options) map.set(option.value, option.scope);
    }
    return map;
  }, [groups]);

  const value = attachmentValue(attach);
  // Uma seção que não existe mais continua visível até o usuário trocar.
  const missing = value !== '' && !byValue.has(value) && attach?.kind === 'section';

  return (
    <div className="assistant-chat__attach" role="group" aria-label={t('Enviar junto com a mensagem')}>
      <label className="assistant-chat__attach-scope">
        <Paperclip size={13} aria-hidden="true" />
        <span>{t('Enviar junto')}</span>
        <select
          value={value}
          onChange={(event) =>
            setChatAttachment(projectId, byValue.get(event.target.value) ?? null)
          }
          title={t('Texto do documento enviado ao Assistente junto com cada mensagem. Quanto menor, mais focada a resposta e menor o uso da cota.')}
        >
          <option value="">{t('Só a conversa e a seleção')}</option>
          <option value="document">{t('Documento inteiro')}</option>
          {missing && attach?.kind === 'section' ? (
            <option value={value}>{attach.title} {t('(seção não encontrada)')}</option>
          ) : null}
          {groups.map((group) => (
            <optgroup key={group.label + group.options[0]?.value} label={group.label}>
              {group.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="assistant-chat__attach-error">
        <input
          type="checkbox"
          checked={attachCompileError}
          onChange={(event) => setChatAttachCompileError(projectId, event.target.checked)}
        />
        {t('Último erro do PDF')}
      </label>
    </div>
  );
}
