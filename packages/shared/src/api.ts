/**
 * Contrato HTTP entre apps/web e apps/server.
 * Todas as rotas ficam sob /api, trocam JSON (exceto upload/download de arquivos)
 * e exigem sessão autenticada (cookie httpOnly `acadoc_session`), salvo /api/auth/login.
 *
 * Erros: status HTTP adequado + corpo `ApiError`.
 */
import type {
  DocumentLanguage,
  Acronym, Comment, ProjectMember, ProjectRole, TextAnchor,
  BibEntry, BibEntryType, Chapter, ChapterContent, ChapterKind, ChapterSummary, CompileJob,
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

// --- Configurações do sistema (somente admin) ---------------------------------
// GET    /api/admin/settings                   -> 200 { settings: AdminSettings }
// PUT    /api/admin/settings                   body UpdateAdminSettingsRequest -> 200 { settings: AdminSettings }
// POST   /api/admin/settings/assistant/test    body { apiKey?: string } (testa a chave informada ou a salva) -> 200 { ok: boolean; message: string }
// A chave da API é guardada criptografada (AES-256-GCM) no banco e NUNCA é devolvida; só `apiKeyHint` (ex.: "sk-…a1b2").
// Valores salvos aqui prevalecem sobre as variáveis de ambiente DEEPSEEK_* (que servem de valor inicial).
export interface AssistantAdminSettings {
  enabled: boolean;
  hasApiKey: boolean;
  apiKeyHint: string | null;
  baseUrl: string;
  model: string;
  visionModel: string;
  ratePerHour: number;
}
export interface AdminSettings { assistant: AssistantAdminSettings }
export interface UpdateAdminSettingsRequest {
  assistant?: Partial<Omit<AssistantAdminSettings, 'hasApiKey' | 'apiKeyHint'>> & {
    /** string define/troca a chave; null remove; ausente mantém */
    apiKey?: string | null;
  };
}

// --- Projetos (cada usuário vê apenas os seus) ----------------------------
// GET    /api/projects            -> 200 { projects: ProjectSummary[] }
// POST   /api/projects            body CreateProjectRequest -> 201 { project: Project }
//        (cria capítulos iniciais conforme o modelo, ex.: Introdução, Fundamentação, Metodologia, Resultados, Conclusão)
// GET    /api/projects/:id        -> 200 { project: Project }
// PATCH  /api/projects/:id        body { title?: string } -> 200 { project: Project }
// DELETE /api/projects/:id        -> 204
// PUT    /api/projects/:id/settings body DocumentSettings -> 200 { project: Project }
// POST   /api/projects/:id/duplicate  -> 201 { project: Project } (copia capítulos, imagens, bibliografia; título "<título> (cópia)")
// GET    /api/projects/:id/export?format=docx|zip -> arquivo (docx via Pandoc; zip com capítulos .md, refs.bib, imagens e metadata.yaml)
//
// Configurações antigas sem campos novos (ex.: `pretextual`) devem ser completadas com defaultSettings ao ler.
export interface CreateProjectRequest { title: string; template: TemplateId; language?: DocumentLanguage }

// --- Capítulos -------------------------------------------------------------
// GET    /api/projects/:id/chapters            -> 200 { chapters: ChapterSummary[] } (ordenados por position)
// POST   /api/projects/:id/chapters            body { title: string; kind?: ChapterKind } -> 201 { chapter: Chapter }
// GET    /api/projects/:id/chapters/:cid       -> 200 { chapter: Chapter }
// PATCH  /api/projects/:id/chapters/:cid       body UpdateChapterRequest -> 200 { chapter: Chapter }
//        Controle otimista: quando `baseUpdatedAt` é enviado e não corresponde ao
//        `updatedAt` atual do capítulo, responde 409 { error: 'conflict', message, chapter }
//        com a versão atual, sem gravar nada (o cliente recarrega e avisa o usuário).
// DELETE /api/projects/:id/chapters/:cid       -> 204
// PUT    /api/projects/:id/chapters/order      body { ids: string[] } -> 200 { chapters: ChapterSummary[] }
export type {
  CommitTrigger, ProjectCommit, ProjectSnapshot, SnapshotBibEntry, SnapshotChapter,
} from './types.js';

export interface UpdateChapterRequest {
  title?: string;
  content?: ChapterContent;
  included?: boolean;
  kind?: ChapterKind;
  wordGoal?: number | null;
  notes?: string;
  /**
   * Versão do capítulo usada como base do salvamento (o `updatedAt` recebido pelo
   * cliente, em ISO 8601). Opcional para compatibilidade; quando presente e
   * diferente da versão atual, o PATCH é recusado com 409 `conflict` e o corpo
   * traz o capítulo atual.
   */
  baseUpdatedAt?: string;
  /**
   * Hash (contentHash) do texto em que o editor se baseou. Se o texto guardado no
   * servidor for outro, o salvamento é recusado com 409 — alterações só de título,
   * notas, meta ou inclusão no PDF nunca causam conflito.
   */
  baseContentHash?: string;
}

// --- Histórico do projeto (controle de versão automático) -----------------------
// Cada ponto (ProjectCommit) é uma fotografia do projeto inteiro: capítulos, configurações, bibliografia e siglas.
// Armazenamento endereçado por conteúdo (hash SHA-256 de cada capítulo/objeto), sem duplicar o que não mudou.
// POST   /api/projects/:id/commits             body { trigger: CommitTrigger; label?: string } -> 201 { commit } | 200 { commit: null } (nada mudou desde o último)
//        O servidor também cria ponto 'auto' em um PATCH de conteúdo quando o último ponto tem mais de 10 min e há mudanças.
// GET    /api/projects/:id/commits?before=<iso>&limit=50   -> 200 { commits: ProjectCommit[] } (mais recente primeiro)
// GET    /api/projects/:id/commits/:cid        -> 200 { snapshot: ProjectSnapshot }
// GET    /api/projects/:id/commits/:cid/chapters/:chapterId -> 200 { chapter: SnapshotChapter } (com conteúdo)
// PATCH  /api/projects/:id/commits/:cid        body { label: string | null } -> 200 { commit } (nomear/desnomear; nomeados nunca são podados)
// POST   /api/projects/:id/commits/:cid/restore body { chapterIds?: string[] } -> 200 { commit } (sem chapterIds = projeto inteiro;
//        antes cria ponto 'restore' com o estado atual; capítulos que não existem mais são recriados com o mesmo id)
// POST   /api/projects/:id/commits/:cid/fork   body { title: string } -> 201 { project } (novo projeto a partir do ponto)
// Retenção: tudo por 7 dias; até 30 dias, 1 por hora; depois, 1 por dia; nomeados sempre mantidos.
// Imagens referenciadas por pontos mantidos não são apagadas do disco ao excluir (exclusão lógica).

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
// PUT    /api/projects/:id/bib/:bid/attachment       multipart (campo `file`, PDF até 50 MB) -> 200 { entry }
// GET    /api/projects/:id/bib/:bid/attachment       -> application/pdf (inline)
// DELETE /api/projects/:id/bib/:bid/attachment       -> 200 { entry }
// POST   /api/projects/:id/bib/doi             body { doi: string } -> 200 { entry: BibEntryInput } (NÃO salva; consulta doi.org/Crossref no servidor; 404 not_found, 502 lookup_failed)
export type { BibEntryInput } from './types.js';
export interface BibImportResult { imported: BibEntry[]; skipped: { key: string; reason: string }[] }

// --- Estatísticas de escrita --------------------------------------------------
// O servidor registra, a cada PATCH de conteúdo, a diferença de palavras (contagem de texto, ignorando nós hint) no dia corrente.
// GET    /api/projects/:id/stats               -> 200 { stats: WritingStats }
// PUT    /api/projects/:id/stats/goal          body { dailyGoal: number | null } -> 200 { stats: WritingStats }

// --- Siglas -----------------------------------------------------------------
// GET    /api/projects/:id/acronyms            -> 200 { acronyms: Acronym[] }
// POST   /api/projects/:id/acronyms            body { key: string; long: string } -> 201 { acronym } | 409 duplicate_key
// PATCH  /api/projects/:id/acronyms/:aid       body { key?: string; long?: string } -> 200 { acronym }
// DELETE /api/projects/:id/acronyms/:aid       -> 204

// --- Compartilhamento (somente owner gerencia) -----------------------------
// GET    /api/projects/:id/members             -> 200 { members: ProjectMember[] } (inclui o owner)
// POST   /api/projects/:id/members             body { username: string; role: 'editor' | 'reviewer' } -> 201 { member }
// PATCH  /api/projects/:id/members/:userId     body { role: 'editor' | 'reviewer' } -> 200 { member }
// DELETE /api/projects/:id/members/:userId     -> 204
// GET /api/projects passa a incluir projetos compartilhados; ProjectSummary ganha `role` (papel do usuário atual).
// Projeto inclui `role`. reviewer recebe 403 em qualquer escrita, exceto comentários.

// --- Comentários --------------------------------------------------------------
// GET    /api/projects/:id/comments?chapterId= -> 200 { comments: Comment[] }
// POST   /api/projects/:id/comments            body { chapterId: string; anchor: TextAnchor; body: string } -> 201 { comment }
// POST   /api/projects/:id/comments/:cid/replies body { body: string } -> 201 { comment }
// PATCH  /api/projects/:id/comments/:cid       body { resolved?: boolean; body?: string (só o autor) } -> 200 { comment }
// DELETE /api/projects/:id/comments/:cid       -> 204 (autor ou owner)

// --- Assistente de escrita (API DeepSeek no servidor; a chave nunca vai ao navegador) -----
// GET    /api/assistant/status                 -> 200 { enabled: boolean } (false se DEEPSEEK_API_KEY ausente)
// POST   /api/projects/:id/assistant           body AssistantRequest -> 200 text/event-stream:
//        eventos `data: {"delta": "..."}` durante a geração e, ao final, `data: {"done": true, "suggestion": AssistantSuggestion}`;
//        erro: `data: {"error": "mensagem amigável"}`. 429 rate_limited, 503 assistant_disabled. reviewer não pode usar (403).
export type AssistantMode = 'edit' | 'continue' | 'caption' | 'equation';

export interface AssistantRequest {
  mode: AssistantMode;
  /** Pedido do usuário em linguagem natural, ou o de uma ação rápida (ex.: "Corrigir gramática") */
  instruction: string;
  chapterId: string;
  /**
   * edit: trecho selecionado em texto com marcadores de nós protegidos, ex.: "como mostra ⟦1⟧ e ⟦2⟧";
   * continue: texto antes do cursor; caption: legenda atual; equation: LaTeX atual (pode ser vazio).
   * Marcadores ⟦n⟧ representam citação, referência cruzada, fórmula, sigla ou nota e DEVEM ser preservados.
   */
  text: string;
  /** Contexto ao redor (texto simples, até ~1500 caracteres de cada lado) */
  before: string;
  after: string;
  /** Descrição legível dos marcadores, ex.: { "1": "citação (Silva, 2024)", "2": "referência à Figura 2" } */
  placeholders: Record<string, string>;
  /** caption: dados da figura; o servidor carrega a imagem pelo imageId e a envia ao modelo de visão */
  figure?: { imageId: string; filename: string; label: string };
}

export type AssistantSuggestion =
  | { kind: 'text'; text: string; explanation: string | null }      // edit/continue (com os mesmos marcadores ⟦n⟧)
  | { kind: 'caption'; caption: string; explanation: string | null }
  | { kind: 'latex'; latex: string; explanation: string | null };

// --- Compilação ------------------------------------------------------------
// POST   /api/projects/:id/compile             -> 202 { job: CompileJob }
// GET    /api/projects/:id/compile/:jobId      -> 200 { job: CompileJob }
// GET    /api/projects/:id/compile/:jobId/pdf  -> application/pdf (?download=1 força Content-Disposition attachment)

export type {
  Acronym, Comment, ProjectMember, ProjectRole, TextAnchor,
  BibEntry, Chapter, ChapterSummary, CompileJob, DocumentSettings, ImageAsset, Project, ProjectSummary, User,
};
