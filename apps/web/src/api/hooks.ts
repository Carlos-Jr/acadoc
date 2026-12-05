import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BibEntryInput,
  ChangePasswordRequest,
  CreateProjectRequest,
  CreateUserRequest,
  DocumentSettings,
  UpdateChapterRequest,
  UpdateUserRequest,
} from '@editmytex/shared';
import { authApi, bibApi, chaptersApi, compileApi, imagesApi, projectsApi, usersApi } from './client';
import { queryKeys } from './keys';
import { useProjectData } from '../editor/projectStore';
import { clearAssistantChats } from '../assistant/chat/store';
import { resetUiPreferences } from '../sidebar/uiStore';

// --- Autenticação ---------------------------------------------------------

export function useMe() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: () => authApi.me().then((result) => result.user),
    retry: false,
    staleTime: 60_000,
  });
}

export function useLogin() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: authApi.login,
    onSuccess: (result) => {
      client.setQueryData(queryKeys.me, result.user);
    },
  });
}

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: authApi.logout,
    onSuccess: () => {
      client.clear();
      useProjectData.getState().clear();
      clearAssistantChats();
      resetUiPreferences();
    },
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (body: ChangePasswordRequest) => authApi.changePassword(body),
  });
}

// --- Usuários -------------------------------------------------------------

export function useUsers(enabled = true) {
  return useQuery({
    queryKey: queryKeys.users,
    queryFn: () => usersApi.list().then((result) => result.users),
    enabled,
  });
}

export function useCreateUser() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateUserRequest) => usersApi.create(body),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.users }),
  });
}

export function useUpdateUser() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateUserRequest }) =>
      usersApi.update(id, body),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.users }),
  });
}

export function useDeleteUser() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => usersApi.remove(id),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.users }),
  });
}

// --- Projetos -------------------------------------------------------------

export function useProjects() {
  return useQuery({
    queryKey: queryKeys.projects,
    queryFn: () => projectsApi.list().then((result) => result.projects),
  });
}

export function useProject(projectId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.project(projectId ?? ''),
    queryFn: () => projectsApi.get(projectId ?? '').then((result) => result.project),
    enabled: Boolean(projectId),
  });
}

export function useCreateProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateProjectRequest) =>
      projectsApi.create(body).then((result) => result.project),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.projects }),
  });
}

export function useUpdateProject(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { title: string }) =>
      projectsApi.update(projectId, body).then((result) => result.project),
    onSuccess: (project) => {
      client.setQueryData(queryKeys.project(projectId), project);
      void client.invalidateQueries({ queryKey: queryKeys.projects });
    },
  });
}

export function useDeleteProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (projectId: string) => projectsApi.remove(projectId),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.projects }),
  });
}

export function useDuplicateProject() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (projectId: string) =>
      projectsApi.duplicate(projectId).then((result) => result.project),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.projects }),
  });
}

export function useUpdateSettings(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (settings: DocumentSettings) =>
      projectsApi.updateSettings(projectId, settings).then((result) => result.project),
    onSuccess: (project) => {
      client.setQueryData(queryKeys.project(projectId), project);
      void client.invalidateQueries({ queryKey: queryKeys.projects });
    },
  });
}

// --- Capítulos ------------------------------------------------------------

export function useChapters(projectId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.chapters(projectId ?? ''),
    queryFn: () => chaptersApi.list(projectId ?? '').then((result) => result.chapters),
    enabled: Boolean(projectId),
  });
}

export function useChapter(
  projectId: string | undefined,
  chapterId: string | null | undefined,
) {
  return useQuery({
    queryKey: queryKeys.chapter(projectId ?? '', chapterId ?? ''),
    queryFn: () =>
      chaptersApi.get(projectId ?? '', chapterId ?? '').then((result) => result.chapter),
    enabled: Boolean(projectId && chapterId),
  });
}

export function useCreateChapter(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (title: string) =>
      chaptersApi.create(projectId, { title }).then((result) => result.chapter),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.chapters(projectId) }),
  });
}

export function useUpdateChapter(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      chapterId,
      body,
    }: {
      chapterId: string;
      body: UpdateChapterRequest;
    }) => chaptersApi.update(projectId, chapterId, body).then((result) => result.chapter),
    onSuccess: (chapter) => {
      client.setQueryData(queryKeys.chapter(projectId, chapter.id), chapter);
      void client.invalidateQueries({ queryKey: queryKeys.chapters(projectId) });
    },
  });
}

export function useDeleteChapter(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (chapterId: string) => chaptersApi.remove(projectId, chapterId),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.chapters(projectId) }),
  });
}

export function useReorderChapters(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) =>
      chaptersApi.reorder(projectId, ids).then((result) => result.chapters),
    onSuccess: (chapters) => {
      client.setQueryData(queryKeys.chapters(projectId), chapters);
    },
  });
}

// --- Imagens --------------------------------------------------------------

export function useImages(projectId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.images(projectId ?? ''),
    queryFn: () => imagesApi.list(projectId ?? '').then((result) => result.images),
    enabled: Boolean(projectId),
  });
}

export function useUploadImage(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => imagesApi.upload(projectId, file).then((result) => result.image),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.images(projectId) }),
  });
}

export function useUpdateImage(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      imageId,
      body,
    }: {
      imageId: string;
      body: { filename?: string; defaultLabel?: string; defaultCaption?: string };
    }) => imagesApi.update(projectId, imageId, body).then((result) => result.image),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.images(projectId) }),
  });
}

export function useDeleteImage(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (imageId: string) => imagesApi.remove(projectId, imageId),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.images(projectId) }),
  });
}

// --- Bibliografia ---------------------------------------------------------

export function useBibliography(projectId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.bibliography(projectId ?? ''),
    queryFn: () => bibApi.list(projectId ?? '').then((result) => result.entries),
    enabled: Boolean(projectId),
  });
}

export function useCreateBibEntry(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: BibEntryInput) =>
      bibApi.create(projectId, body).then((result) => result.entry),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.bibliography(projectId) }),
  });
}

export function useUpdateBibEntry(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ entryId, body }: { entryId: string; body: Partial<BibEntryInput> }) =>
      bibApi.update(projectId, entryId, body).then((result) => result.entry),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.bibliography(projectId) }),
  });
}

export function useDeleteBibEntry(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (entryId: string) => bibApi.remove(projectId, entryId),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.bibliography(projectId) }),
  });
}

export function useImportBibtex(projectId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (bibtex: string) => bibApi.importBibtex(projectId, bibtex),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.bibliography(projectId) }),
  });
}

// --- Compilação -----------------------------------------------------------

export function useStartCompile(projectId: string) {
  return useMutation({
    mutationFn: (mode: 'full' | 'draft' = 'full') =>
      compileApi.start(projectId, mode).then((result) => result.job),
  });
}

export function useCompileJob(projectId: string, jobId: string | null) {
  return useQuery({
    queryKey: queryKeys.compileJob(projectId, jobId ?? ''),
    queryFn: () =>
      compileApi.get(projectId, jobId ?? '').then((result) => result.job),
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const job = query.state.data;
      if (!job) return 1000;
      return job.status === 'success' || job.status === 'error' ? false : 1000;
    },
  });
}
