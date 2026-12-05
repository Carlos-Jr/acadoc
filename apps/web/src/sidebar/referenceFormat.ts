/**
 * Referência formatada para pré-visualização.
 *
 * O PDF é montado pelo Pandoc com o estilo CSL escolhido; aqui a referência é
 * aproximada para o usuário conferir os dados antes de salvar (Diálogo de DOI e
 * formulário manual). O texto é sempre em português.
 */
import { t, decodeLatexText, type BibEntryInput } from '@editmytex/shared';
import type { BibEntryType, CitationStyle } from '@editmytex/shared';

interface Author {
  family: string;
  given: string;
}

/** Nome em "Sobrenome, Nome" ou "Nome Sobrenome" → partes. */
function parseAuthor(raw: string): Author {
  const text = decodeLatexText(raw).trim().replace(/^\{|\}$/g, '');
  const comma = text.indexOf(',');
  if (comma !== -1) {
    return { family: text.slice(0, comma).trim(), given: text.slice(comma + 1).trim() };
  }
  const parts = text.split(/\s+/).filter(Boolean);
  const family = parts.pop() ?? '';
  return { family, given: parts.join(' ') };
}

export function parseAuthors(raw: string | undefined): Author[] {
  if (!raw) return [];
  const value = raw.trim();
  if (!value) return [];

  if (value.includes(' and ')) {
    return value
      .split(/\s+and\s+/i)
      .map((author) => author.trim())
      .filter(Boolean)
      .map(parseAuthor);
  }

  if (value.includes(';')) {
    return value
      .split(';')
      .map((author) => author.trim())
      .filter(Boolean)
      .map(parseAuthor);
  }

  return [parseAuthor(value)];
}

function upperFamily(author: Author): string {
  return author.family.toLocaleUpperCase('pt-BR');
}

function abntAuthors(authors: Author[]): string {
  return authors
    .map((author) => (author.given ? `${upperFamily(author)}, ${author.given}` : upperFamily(author)))
    .join('; ');
}

function initials(given: string): string {
  return given
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => `${part[0]?.toLocaleUpperCase('pt-BR')}.`)
    .join(' ');
}

function apaAuthors(authors: Author[]): string {
  if (authors.length === 0) return '';
  const names = authors.map((author) =>
    author.given ? `${author.family}, ${initials(author.given)}` : author.family,
  );
  if (names.length === 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')}, & ${names.at(-1)}`;
}

function ieeeAuthors(authors: Author[]): string {
  return authors
    .map((author) => (author.given ? `${initials(author.given)} ${author.family}` : author.family))
    .join(', ');
}

function field(fields: Record<string, string>, name: string): string {
  return decodeLatexText(fields[name] ?? '').trim();
}

function pages(fields: Record<string, string>): string {
  return field(fields, 'pages').replace(/--/g, '-');
}

function year(fields: Record<string, string>): string {
  const value = field(fields, 'year') || field(fields, 'date');
  const match = /\d{4}/.exec(value);
  return match ? match[0] : '';
}

function doi(fields: Record<string, string>): string {
  const value = field(fields, 'doi');
  if (!value) return '';
  return value.startsWith('http') ? value : `https://doi.org/${value}`;
}

function period(fields: Record<string, string>): string {
  return field(fields, 'journal') || field(fields, 'booktitle') || field(fields, 'publisher');
}

function abntReference(type: BibEntryType, fields: Record<string, string>): string {
  const authors = abntAuthors(parseAuthors(fields.author || fields.editor));
  const title = field(fields, 'title');
  const y = year(fields);
  const p = pages(fields);

  const start = [authors, title].filter(Boolean).join('. ');
  const suffix = start ? `${start}.` : '';

  if (type === 'article') {
    const parts = [
      field(fields, 'journal'),
      field(fields, 'volume') ? `v. ${field(fields, 'volume')}` : '',
      field(fields, 'number') ? `n. ${field(fields, 'number')}` : '',
      p ? `p. ${p}` : '',
      y,
    ].filter(Boolean);
    return `${suffix} ${parts.join(', ')}.${doi(fields) ? ` ${doi(fields)}.` : ''}`.trim();
  }

  if (type === 'inproceedings' || type === 'incollection' || type === 'inbook') {
    const container = field(fields, 'booktitle') || field(fields, 'journal');
    const place = field(fields, 'address');
    const publisher = field(fields, 'publisher');
    const parts = [
      container ? t('In: {0}', { 0: container.toLocaleUpperCase('pt-BR') }) : '',
      place,
      publisher,
      y,
      p ? `p. ${p}` : '',
    ].filter(Boolean);
    return `${suffix} ${parts.join(', ')}.`.trim();
  }

  if (type === 'mastersthesis' || type === 'phdthesis') {
    const kind = type === 'mastersthesis' ? t('Dissertação (Mestrado)') : t('Tese (Doutorado)');
    const school = field(fields, 'school') || field(fields, 'institution');
    const place = field(fields, 'address');
    return `${suffix} ${y}. ${kind} – ${school}${place ? `, ${place}` : ''}, ${y}.`.trim();
  }

  if (type === 'online') {
    const url = field(fields, 'url');
    const accessed = field(fields, 'urldate');
    return [
      suffix,
      y ? `${y}.` : '',
      url ? t('Disponível em: {url}.', { url }) : '',
      accessed ? t('Acesso em: {accessed}.', { accessed }) : '',
    ]
      .filter(Boolean)
      .join(' ')
      .trim();
  }

  const publisher = field(fields, 'publisher');
  const place = field(fields, 'address');
  const edition = field(fields, 'edition');
  const parts = [
    edition ? `${edition}. ed.` : '',
    place && publisher ? `${place}: ${publisher}` : publisher || place,
    y,
  ].filter(Boolean);
  return `${suffix} ${parts.join(', ')}.`.trim();
}

function apaReference(type: BibEntryType, fields: Record<string, string>): string {
  const authors = apaAuthors(parseAuthors(fields.author || fields.editor));
  const y = year(fields);
  const title = field(fields, 'title');
  const p = pages(fields);

  if (type === 'article') {
    const journal = field(fields, 'journal');
    const volume = field(fields, 'volume');
    const number = field(fields, 'number');
    const source = [journal, volume ? `${volume}${number ? `(${number})` : ''}` : '', p]
      .filter(Boolean)
      .join(', ');
    return `${authors} (${y}). ${title}. ${source}.${doi(fields) ? ` ${doi(fields)}` : ''}`.trim();
  }

  if (type === 'inproceedings' || type === 'incollection' || type === 'inbook') {
    const container = field(fields, 'booktitle');
    return t('{authors} ({y}). {title}. In: {container}{0}.{1}', { authors, y, title, container, 0: p ? t(' (pp. {p})', { p }) : '', 1: doi(fields) ? ` ${doi(fields)}` : '' }).trim();
  }

  if (type === 'mastersthesis' || type === 'phdthesis') {
    const school = field(fields, 'school') || field(fields, 'institution');
    return `${authors} (${y}). ${title} [${type === 'mastersthesis' ? t('Dissertação') : t('Tese')}, ${school}].`.trim();
  }

  if (type === 'online') {
    return `${authors} (${y}). ${title}. ${field(fields, 'url')}`.trim();
  }

  const publisher = field(fields, 'publisher');
  return `${authors} (${y}). ${title}. ${publisher}.`.trim();
}

function ieeeReference(type: BibEntryType, fields: Record<string, string>): string {
  const authors = ieeeAuthors(parseAuthors(fields.author || fields.editor));
  const y = year(fields);
  const title = field(fields, 'title');
  const p = pages(fields);

  if (type === 'article') {
    const volume = field(fields, 'volume');
    const number = field(fields, 'number');
    const parts = [
      field(fields, 'journal'),
      volume ? `vol. ${volume}` : '',
      number ? `no. ${number}` : '',
      p ? `pp. ${p}` : '',
      y,
    ].filter(Boolean);
    return `${authors}, "${title}," ${parts.join(', ')}.${doi(fields) ? ` doi: ${doi(fields)}.` : ''}`.trim();
  }

  if (type === 'inproceedings' || type === 'incollection' || type === 'inbook') {
    return t('{authors}, "{title}," in {0}{1}, {y}.', { authors, title, 0: field(fields, 'booktitle'), 1: p ? t(', pp. {p}', { p }) : '', y }).trim();
  }

  if (type === 'mastersthesis' || type === 'phdthesis') {
    return `${authors}, "${title}," ${type === 'mastersthesis' ? t('M.Sc. dissertation') : t('Ph.D. dissertation')}, ${field(fields, 'school') || field(fields, 'institution')}, ${y}.`.trim();
  }

  if (type === 'online') {
    return t('{authors}, "{title}," {y}. [Online]. Available: {0}', { authors, title, y, 0: field(fields, 'url') }).trim();
  }

  return `${authors}, ${title}. ${field(fields, 'address') ? `${field(fields, 'address')}: ` : ''}${field(fields, 'publisher')}, ${y}.`.trim();
}

/** Referência completa no estilo do projeto. */
export function formatReference(
  entry: Pick<BibEntryInput, 'type' | 'fields'>,
  style: CitationStyle = 'abnt',
): string {
  const fields = entry.fields ?? {};
  const hasContent = Object.values(fields).some((value) => String(value).trim().length > 0);
  if (!hasContent) return '';

  const text =
    style === 'apa'
      ? apaReference(entry.type, fields)
      : style === 'ieee'
        ? ieeeReference(entry.type, fields)
        : abntReference(entry.type, fields);

  return text.replace(/\s+/g, ' ').replace(/\s([.,;])/g, '$1').trim();
}
