/**
 * Contrato HTTP entre apps/web e apps/server.
 * Todas as rotas ficam sob /api, trocam JSON (exceto upload/download de arquivos)
 * e exigem sessão autenticada (cookie httpOnly `acadoc_session`), salvo /api/auth/login.
 *
 * Erros: status HTTP adequado + corpo `ApiError`.
 */
import type {
  BibEntry, BibEntryType, Chapter, ChapterContent, ChapterSummary, CompileJob,
  DocumentSettings, ImageAsset, Project, ProjectSummary, TemplateId, User, UserRole,
} from './types.js';

export interface ApiError {
  error: string; // código estável, ex.: 'invalid_credentials', 'not_found', 'forbidden', 'validation', 'duplicate_key'
  message: string; // mensagem em português para o usuário
}

// --- Autenticação --------------------------------------------------------
// POST /api/auth/login        body LoginRequest  -> 200 { user: User } | 401
// POST /api/auth/logout       -> 204
// GET  /api/auth/me           -> 200 { user: User } | 401
// POST /api/auth/password     body ChangePasswordRequest -> 204 | 400
export interface LoginRequest { username: string; password: string }
export interface ChangePasswordRequest { currentPassword: string; newPassword: string }

// --- Usuários (somente admin; não existe auto-registro) ------------------
// GET    /api/users               -> 200 { users: User[] }
// POST   /api/users               body CreateUserRequest -> 201 { user: User } | 409 duplicate
// PATCH  /api/users/:id           body UpdateUserRequest -> 200 { user: User }
// DELETE /api/users/:id           -> 204 (admin não pode remover a si mesmo)
export interface CreateUserRequest { username: string; displayName: string; password: string; role: UserRole }
export interface UpdateUserRequest { displayName?: string; password?: string; role?: UserRole }

// --- Projetos (cada usuário vê apenas os seus) ----------------------------
// GET    /api/projects            -> 200 { projects: ProjectSummary[] }
// POST   /api/projects            body CreateProjectRequest -> 201 { project: Project }
//        (cria capítulos iniciais conforme o modelo, ex.: Introdução, Fundamentação, Metodologia, Resultados, Conclusão)
// GET    /api/projects/:id        -> 200 { project: Project }
// PATCH  /api/projects/:id        body { title?: string } -> 200 { project: Project }
// DELETE /api/projects/:id        -> 204
// PUT    /api/projects/:id/settings body DocumentSettings -> 200 { project: Project }
export interface CreateProjectRequest { title: string; template: TemplateId }

// --- Capítulos -------------------------------------------------------------
// GET    /api/projects/:id/chapters            -> 200 { chapters: ChapterSummary[] } (ordenados por position)
// POST   /api/projects/:id/chapters            body { title: string } -> 201 { chapter: Chapter }
// GET    /api/projects/:id/chapters/:cid       -> 200 { chapter: Chapter }
// PATCH  /api/projects/:id/chapters/:cid       body UpdateChapterRequest -> 200 { chapter: Chapter }
// DELETE /api/projects/:id/chapters/:cid       -> 204
// PUT    /api/projects/:id/chapters/order      body { ids: string[] } -> 200 { chapters: ChapterSummary[] }
export interface UpdateChapterRequest { title?: string; content?: ChapterContent; included?: boolean }

// --- Imagens ---------------------------------------------------------------
// GET    /api/projects/:id/images              -> 200 { images: ImageAsset[] }
// POST   /api/projects/:id/images              multipart (campo `file`; png, jpg, svg, pdf; máx. 15 MB) -> 201 { image: ImageAsset }
// PATCH  /api/projects/:id/images/:iid         body { defaultLabel?: string; defaultCaption?: string; filename?: string } -> 200 { image }
// DELETE /api/projects/:id/images/:iid         -> 204
// GET    /api/projects/:id/images/:iid/file    -> bytes da imagem (Content-Type original)

// --- Bibliografia ----------------------------------------------------------
// GET    /api/projects/:id/bib                 -> 200 { entries: BibEntry[] }
// POST   /api/projects/:id/bib                 body BibEntryInput -> 201 { entry } | 409 duplicate_key
// PATCH  /api/projects/:id/bib/:bid            body Partial<BibEntryInput> -> 200 { entry }
// DELETE /api/projects/:id/bib/:bid            -> 204
// POST   /api/projects/:id/bib/import          body { bibtex: string } -> 200 BibImportResult
// GET    /api/projects/:id/bib/export          -> text/x-bibtex (arquivo .bib)
export interface BibEntryInput { key: string; type: BibEntryType; fields: Record<string, string> }
export interface BibImportResult { imported: BibEntry[]; skipped: { key: string; reason: string }[] }

// --- Compilação ------------------------------------------------------------
// POST   /api/projects/:id/compile             -> 202 { job: CompileJob }
// GET    /api/projects/:id/compile/:jobId      -> 200 { job: CompileJob }
// GET    /api/projects/:id/compile/:jobId/pdf  -> application/pdf (?download=1 força Content-Disposition attachment)

export type {
  BibEntry, Chapter, ChapterSummary, CompileJob, DocumentSettings, ImageAsset, Project, ProjectSummary, User,
};
