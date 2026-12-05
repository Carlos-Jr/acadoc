import type {
  DocumentSettings,
  FooterPosition,
  FooterSettings,
} from '@editmytex/shared';
import { t, FOOTER_POSITION_LABELS, FOOTER_POSITIONS } from '@editmytex/shared';
import { Info } from 'lucide-react';
import { InfoTip, Select, Toggle } from '../../ui';
// Estilos compartilhados das abas de configurações (inclusive a faixa de pré-visualização).
import './settings-extra.css';

export interface FooterPanelProps {
  draft: DocumentSettings;
  /** Título do projeto, usado na pré-visualização quando o documento ainda não tem título. */
  projectTitle: string;
  onChange: (patch: Partial<DocumentSettings>) => void;
}

type FooterKey = keyof FooterSettings;

/** Rótulo de exemplo do nome do capítulo na pré-visualização. */
export const FOOTER_SECTION_EXAMPLE = t('1 Introdução');

const FOOTER_ROWS: Array<{ key: FooterKey; label: string; description: string }> = [
  {
    key: 'pageNumber',
    label: t('Número da página'),
    description: t('Imprime o número no rodapé; no cabeçalho ele deixa de aparecer.'),
  },
  {
    key: 'documentTitle',
    label: t('Título do documento'),
    description: t('Repete o título do trabalho em todas as páginas textuais.'),
  },
  {
    key: 'sectionName',
    label: t('Nome do capítulo'),
    description: t('Mostra o capítulo aberto em cada página, por exemplo "1 Introdução".'),
  },
];

/**
 * O rodapé configurável vale para o template acadêmico (ABNT) e para o artigo
 * genérico. SBC e IEEE seguem o padrão da publicação e não aceitam a opção.
 */
export function footerSupported(
  template: DocumentSettings['template'],
  layout: DocumentSettings['articleLayout'],
): boolean {
  if (template !== 'artigo') return true;
  return layout !== 'sbc' && layout !== 'ieee';
}

/**
 * Itens da faixa de rodapé por posição, na mesma ordem do PDF (número, título
 * e capítulo). Itens vazios não entram; os que dividem a posição ficam juntos.
 */
export function footerPreview(
  settings: FooterSettings,
  documentTitle: string,
): Record<FooterPosition, string[]> {
  const positions: Record<FooterPosition, string[]> = { left: [], center: [], right: [] };
  const add = (text: string, position: FooterPosition) => {
    positions[position].push(text);
  };

  if (settings.pageNumber.enabled) add('12', settings.pageNumber.position);
  if (settings.documentTitle.enabled && documentTitle) {
    add(documentTitle, settings.documentTitle.position);
  }
  if (settings.sectionName.enabled) add(FOOTER_SECTION_EXAMPLE, settings.sectionName.position);

  return positions;
}

/** Aba "Rodapé": número da página, título do documento e nome do capítulo. */
export function FooterPanel({ draft, projectTitle, onChange }: FooterPanelProps) {
  const supported = footerSupported(draft.template, draft.articleLayout);
  const documentTitle = draft.info.title.trim() || projectTitle.trim();
  const preview = footerPreview(draft.footer, documentTitle);

  const updateItem = (key: FooterKey, patch: Partial<FooterSettings[FooterKey]>) => {
    onChange({ footer: { ...draft.footer, [key]: { ...draft.footer[key], ...patch } } });
  };

  return (
    <div className="settings-stack">
      {supported ? null : (
        <div className="settings-suggestion" role="status">
          <Info size={17} aria-hidden="true" />
          <p>{t('Este leiaute segue o padrão da publicação e não permite configurar o rodapé.')}</p>
        </div>
      )}

      <div className="footer-rows">
        {FOOTER_ROWS.map((row) => {
          const item = draft.footer[row.key];
          return (
            <div className="footer-row" key={row.key}>
              <Toggle
                label={row.label}
                description={row.description}
                checked={item.enabled}
                disabled={!supported}
                onChange={(enabled) => updateItem(row.key, { enabled })}
              />
              <Select
                label={t('Posição de "{label}"', { label: row.label })}
                value={item.position}
                disabled={!supported || !item.enabled}
                onChange={(event) =>
                  updateItem(row.key, { position: event.target.value as FooterPosition })
                }
                options={FOOTER_POSITIONS.map((position) => ({
                  value: position,
                  label: FOOTER_POSITION_LABELS[position],
                }))}
              />
            </div>
          );
        })}
      </div>

      {supported ? (
        <div className="footer-preview-block">
          <span className="footer-preview-block__heading">
            <span className="footer-preview-block__title">{t('Pré-visualização')}</span>
            <InfoTip label={t('Sobre a pré-visualização do rodapé')}>
              {t('Itens na mesma posição aparecem juntos, separados por “ · ”.')}
            </InfoTip>
          </span>
          <div className="footer-preview" data-testid="footer-preview">
            {FOOTER_POSITIONS.map((position) => (
              <span
                key={position}
                className={`footer-preview__cell footer-preview__cell--${position}`}
              >
                {preview[position].join(' · ') || '\u00a0'}
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
