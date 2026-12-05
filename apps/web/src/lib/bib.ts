import type { BibEntryType } from '@editmytex/shared';
import { t } from '@editmytex/shared';

export interface BibFieldDefinition {
  name: string;
  label: string;
  placeholder?: string;
  wide?: boolean;
}

export const BIB_TYPE_OPTIONS: Array<{ value: BibEntryType; label: string }> = [
  { value: 'article', label: t('Artigo em periódico') },
  { value: 'book', label: t('Livro') },
  { value: 'inbook', label: t('Capítulo de livro') },
  { value: 'incollection', label: t('Capítulo em coletânea') },
  { value: 'inproceedings', label: t('Trabalho em evento') },
  { value: 'mastersthesis', label: t('Dissertação de mestrado') },
  { value: 'phdthesis', label: t('Tese de doutorado') },
  { value: 'techreport', label: t('Relatório técnico') },
  { value: 'misc', label: t('Outros') },
  { value: 'online', label: t('Página na internet') },
  { value: 'unpublished', label: t('Não publicado') },
];

export function bibTypeLabel(type: BibEntryType): string {
  return BIB_TYPE_OPTIONS.find((option) => option.value === type)?.label ?? type;
}

const COMMON_FIELDS: BibFieldDefinition[] = [
  { name: 'author', label: t('Autores'), placeholder: t('Sobrenome, Nome and Sobrenome, Nome'), wide: true },
  { name: 'title', label: t('Título'), wide: true },
  { name: 'year', label: t('Ano'), placeholder: '2024' },
];

const EXTRA_FIELDS: Record<BibEntryType, BibFieldDefinition[]> = {
  article: [
    { name: 'journal', label: t('Periódico'), wide: true },
    { name: 'volume', label: t('Volume') },
    { name: 'number', label: t('Número') },
    { name: 'pages', label: t('Páginas'), placeholder: '10--20' },
    { name: 'doi', label: 'DOI' },
    { name: 'url', label: 'URL', wide: true },
  ],
  book: [
    { name: 'publisher', label: t('Editora') },
    { name: 'address', label: t('Local') },
    { name: 'edition', label: t('Edição') },
    { name: 'isbn', label: 'ISBN' },
    { name: 'url', label: 'URL', wide: true },
  ],
  inbook: [
    { name: 'booktitle', label: t('Livro'), wide: true },
    { name: 'editor', label: t('Organizadores'), wide: true },
    { name: 'publisher', label: t('Editora') },
    { name: 'pages', label: t('Páginas') },
    { name: 'chapter', label: t('Capítulo') },
  ],
  incollection: [
    { name: 'booktitle', label: t('Coletânea'), wide: true },
    { name: 'editor', label: t('Organizadores'), wide: true },
    { name: 'publisher', label: t('Editora') },
    { name: 'pages', label: t('Páginas') },
  ],
  inproceedings: [
    { name: 'booktitle', label: t('Anais do evento'), wide: true },
    { name: 'editor', label: t('Organizadores'), wide: true },
    { name: 'organization', label: t('Organização') },
    { name: 'publisher', label: t('Editora') },
    { name: 'pages', label: t('Páginas') },
    { name: 'address', label: t('Local') },
  ],
  mastersthesis: [
    { name: 'school', label: t('Instituição'), wide: true },
    { name: 'address', label: t('Local') },
  ],
  phdthesis: [
    { name: 'school', label: t('Instituição'), wide: true },
    { name: 'address', label: t('Local') },
  ],
  techreport: [
    { name: 'institution', label: t('Instituição'), wide: true },
    { name: 'number', label: t('Número') },
    { name: 'address', label: t('Local') },
  ],
  misc: [
    { name: 'howpublished', label: t('Como foi publicado'), wide: true },
    { name: 'note', label: t('Nota'), wide: true },
    { name: 'url', label: 'URL', wide: true },
  ],
  online: [
    { name: 'organization', label: t('Organização') },
    { name: 'url', label: 'URL', wide: true },
    { name: 'urldate', label: t('Data de acesso'), placeholder: '2024-05-10' },
  ],
  unpublished: [
    { name: 'note', label: t('Nota'), wide: true },
    { name: 'howpublished', label: t('Como foi publicado'), wide: true },
  ],
};

export function bibFieldsFor(type: BibEntryType): BibFieldDefinition[] {
  return [...COMMON_FIELDS, ...(EXTRA_FIELDS[type] ?? [])];
}
