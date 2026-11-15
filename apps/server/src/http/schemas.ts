import { z } from 'zod';

import type {
  ChangePasswordRequest,
  CreateProjectRequest,
  CreateUserRequest,
  DocumentSettings,
  LoginRequest,
  UpdateChapterRequest,
  UpdateUserRequest,
} from '@acadoc/shared';

export const TEMPLATE_IDS = ['artigo', 'tcc', 'dissertacao', 'tese'] as const;
export const BIB_ENTRY_TYPES = [
  'article',
  'book',
  'inbook',
  'incollection',
  'inproceedings',
  'mastersthesis',
  'phdthesis',
  'techreport',
  'misc',
  'online',
  'unpublished',
] as const;

const usernameSchema = z
  .string()
  .trim()
  .min(1, 'Informe o nome de usuário.')
  .max(64, 'O nome de usuário deve ter no máximo 64 caracteres.');

const passwordSchema = z
  .string()
  .min(6, 'A senha deve ter pelo menos 6 caracteres.')
  .max(200, 'A senha deve ter no máximo 200 caracteres.');

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Informe o nome de usuário.'),
  password: z.string().min(1, 'Informe a senha.'),
}) satisfies z.ZodType<LoginRequest>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Informe a senha atual.'),
  newPassword: passwordSchema,
}) satisfies z.ZodType<ChangePasswordRequest>;

export const createUserSchema = z.object({
  username: usernameSchema,
  displayName: z
    .string()
    .trim()
    .min(1, 'Informe o nome de exibição.')
    .max(120, 'O nome de exibição deve ter no máximo 120 caracteres.'),
  password: passwordSchema,
  role: z.enum(['admin', 'user']),
}) satisfies z.ZodType<CreateUserRequest>;

export const updateUserSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(1, 'Informe o nome de exibição.')
      .max(120, 'O nome de exibição deve ter no máximo 120 caracteres.')
      .optional(),
    password: passwordSchema.optional(),
    role: z.enum(['admin', 'user']).optional(),
  }) satisfies z.ZodType<UpdateUserRequest>;

export const createProjectSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Informe o título do projeto.')
    .max(300, 'O título deve ter no máximo 300 caracteres.'),
  template: z.enum(TEMPLATE_IDS),
}) satisfies z.ZodType<CreateProjectRequest>;

export const updateProjectSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Informe o título do projeto.')
      .max(300, 'O título deve ter no máximo 300 caracteres.')
      .optional(),
  });

const academicInfoSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  authors: z.array(z.string()),
  advisor: z.string(),
  coAdvisor: z.string(),
  institution: z.string(),
  faculty: z.string(),
  program: z.string(),
  city: z.string(),
  year: z.string(),
  preamble: z.string(),
  abstractPt: z.string(),
  keywordsPt: z.array(z.string()),
  abstractEn: z.string(),
  keywordsEn: z.array(z.string()),
});

const documentElementsSchema = z.object({
  cover: z.boolean(),
  titlePage: z.boolean(),
  abstract: z.boolean(),
  toc: z.boolean(),
  listOfFigures: z.boolean(),
  listOfTables: z.boolean(),
  bibliography: z.boolean(),
});

export const documentSettingsSchema = z.object({
  template: z.enum(TEMPLATE_IDS),
  info: academicInfoSchema,
  elements: documentElementsSchema,
  citationStyle: z.enum(['abnt', 'apa', 'ieee']),
  fontSize: z.union([z.literal(10), z.literal(11), z.literal(12)]),
  lineSpacing: z.union([z.literal(1), z.literal(1.5), z.literal(2)]),
  paper: z.enum(['a4', 'letter']),
}) satisfies z.ZodType<DocumentSettings>;

/** O conteúdo do capítulo é validado apenas no nível superior: doc do TipTap. */
export const chapterContentSchema = z
  .object({ type: z.literal('doc', { message: 'O conteúdo do capítulo deve ser um documento.' }) })
  .catchall(z.unknown());

export const createChapterSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Informe o título do capítulo.')
    .max(300, 'O título deve ter no máximo 300 caracteres.'),
});

export const updateChapterSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Informe o título do capítulo.')
      .max(300, 'O título deve ter no máximo 300 caracteres.')
      .optional(),
    content: chapterContentSchema.optional(),
    included: z.boolean().optional(),
  }) satisfies z.ZodType<UpdateChapterRequest>;

export const chapterOrderSchema = z.object({
  ids: z
    .array(z.string().min(1))
    .min(1, 'Informe a ordem dos capítulos.')
    .refine((ids) => new Set(ids).size === ids.length, 'A ordem contém capítulos repetidos.'),
});

export const imageUpdateSchema = z
  .object({
    defaultLabel: z
      .string()
      .trim()
      .min(1, 'Informe o rótulo da figura.')
      .max(200, 'O rótulo deve ter no máximo 200 caracteres.')
      .optional(),
    defaultCaption: z
      .string()
      .trim()
      .max(500, 'A legenda deve ter no máximo 500 caracteres.')
      .optional(),
    filename: z
      .string()
      .trim()
      .min(1, 'Informe o nome do arquivo.')
      .max(255, 'O nome do arquivo deve ter no máximo 255 caracteres.')
      .optional(),
  });

export const bibEntryInputSchema = z.object({
  key: z
    .string()
    .trim()
    .min(1, 'Informe a chave de citação.')
    .max(200, 'A chave deve ter no máximo 200 caracteres.'),
  type: z.enum(BIB_ENTRY_TYPES),
  fields: z.record(z.string(), z.string()),
});

export const bibEntryUpdateSchema = z
  .object({
    key: z
      .string()
      .trim()
      .min(1, 'Informe a chave de citação.')
      .max(200, 'A chave deve ter no máximo 200 caracteres.')
      .optional(),
    type: z.enum(BIB_ENTRY_TYPES).optional(),
    fields: z.record(z.string(), z.string()).optional(),
  });

export const bibImportSchema = z.object({
  bibtex: z.string().min(1, 'Cole o conteúdo BibTeX para importar.'),
});
