import type { BibEntryType } from '@editmytex/shared';

export interface BibFieldDefinition {
  name: string;
  label: string;
  placeholder?: string;
  wide?: boolean;
}

export const BIB_TYPE_OPTIONS: Array<{ value: BibEntryType; label: string }> = [
  { value: 'article', label: 'Artigo em periódico' },
  { value: 'book', label: 'Livro' },
  { value: 'inbook', label: 'Capítulo de livro' },
  { value: 'incollection', label: 'Capítulo em coletânea' },
  { value: 'inproceedings', label: 'Trabalho em evento' },
  { value: 'mastersthesis', label: 'Dissertação de mestrado' },
  { value: 'phdthesis', label: 'Tese de doutorado' },
  { value: 'techreport', label: 'Relatório técnico' },
  { value: 'misc', label: 'Outros' },
  { value: 'online', label: 'Página na internet' },
  { value: 'unpublished', label: 'Não publicado' },
];

export function bibTypeLabel(type: BibEntryType): string {
  return BIB_TYPE_OPTIONS.find((option) => option.value === type)?.label ?? type;
}

const COMMON_FIELDS: BibFieldDefinition[] = [
  { name: 'author', label: 'Autores', placeholder: 'Sobrenome, Nome and Sobrenome, Nome', wide: true },
  { name: 'title', label: 'Título', wide: true },
  { name: 'year', label: 'Ano', placeholder: '2024' },
];

const EXTRA_FIELDS: Record<BibEntryType, BibFieldDefinition[]> = {
  article: [
    { name: 'journal', label: 'Periódico', wide: true },
    { name: 'volume', label: 'Volume' },
    { name: 'number', label: 'Número' },
    { name: 'pages', label: 'Páginas', placeholder: '10--20' },
    { name: 'doi', label: 'DOI' },
    { name: 'url', label: 'URL', wide: true },
  ],
  book: [
    { name: 'publisher', label: 'Editora' },
    { name: 'address', label: 'Local' },
    { name: 'edition', label: 'Edição' },
    { name: 'isbn', label: 'ISBN' },
    { name: 'url', label: 'URL', wide: true },
  ],
  inbook: [
    { name: 'booktitle', label: 'Livro', wide: true },
    { name: 'editor', label: 'Organizadores', wide: true },
    { name: 'publisher', label: 'Editora' },
    { name: 'pages', label: 'Páginas' },
    { name: 'chapter', label: 'Capítulo' },
  ],
  incollection: [
    { name: 'booktitle', label: 'Coletânea', wide: true },
    { name: 'editor', label: 'Organizadores', wide: true },
    { name: 'publisher', label: 'Editora' },
    { name: 'pages', label: 'Páginas' },
  ],
  inproceedings: [
    { name: 'booktitle', label: 'Anais do evento', wide: true },
    { name: 'editor', label: 'Organizadores', wide: true },
    { name: 'organization', label: 'Organização' },
    { name: 'publisher', label: 'Editora' },
    { name: 'pages', label: 'Páginas' },
    { name: 'address', label: 'Local' },
  ],
  mastersthesis: [
    { name: 'school', label: 'Instituição', wide: true },
    { name: 'address', label: 'Local' },
  ],
  phdthesis: [
    { name: 'school', label: 'Instituição', wide: true },
    { name: 'address', label: 'Local' },
  ],
  techreport: [
    { name: 'institution', label: 'Instituição', wide: true },
    { name: 'number', label: 'Número' },
    { name: 'address', label: 'Local' },
  ],
  misc: [
    { name: 'howpublished', label: 'Como foi publicado', wide: true },
    { name: 'note', label: 'Nota', wide: true },
    { name: 'url', label: 'URL', wide: true },
  ],
  online: [
    { name: 'organization', label: 'Organização' },
    { name: 'url', label: 'URL', wide: true },
    { name: 'urldate', label: 'Data de acesso', placeholder: '2024-05-10' },
  ],
  unpublished: [
    { name: 'note', label: 'Nota', wide: true },
    { name: 'howpublished', label: 'Como foi publicado', wide: true },
  ],
};

export function bibFieldsFor(type: BibEntryType): BibFieldDefinition[] {
  return [...COMMON_FIELDS, ...(EXTRA_FIELDS[type] ?? [])];
}
