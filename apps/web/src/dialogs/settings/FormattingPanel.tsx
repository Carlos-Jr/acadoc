import type { CitationStyle, DocumentSettings } from '@editmytex/shared';
import './settings-extra.css';
import { Info } from 'lucide-react';
import { Button, InfoTip, Select } from '../../ui';
import { CodeThemePicker } from './CodeThemePicker';
import { t } from '@editmytex/shared';

/** Estilos oferecidos na interface (o APA não é mais oferecido), com o exemplo no texto. */
export const CITATION_STYLE_OPTIONS: Array<{ value: CitationStyle; label: string }> = [
  { value: 'abnt', label: t('ABNT autor-data — (Silva, 2024)') },
  { value: 'abnt-numeric', label: t('ABNT numérico — (1)') },
  { value: 'ieee', label: t('IEEE — [1]') },
];

/** Como a citação aparece no texto, nas duas formas, para o estilo escolhido. */
const CITATION_EXAMPLES: Partial<Record<CitationStyle, { parenthetical: string; narrative: string }>> = {
  abnt: { parenthetical: t('(Silva, 2024, p. 10)'), narrative: t('Segundo Silva (2024)') },
  'abnt-numeric': { parenthetical: t('(1, p. 10)'), narrative: t('Segundo Silva (1)') },
  ieee: { parenthetical: t('[1, p. 10]'), narrative: t('Segundo Silva [1]') },
};

export interface FormattingPanelProps {
  draft: DocumentSettings;
  /** Indica que o projeto usava APA em uma versão anterior. */
  legacyApa: boolean;
  onChange: (patch: Partial<DocumentSettings>) => void;
}

/**
 * Aba "Formatação". Quando o artigo usa layout IEEE com citação ABNT, sugere
 * o estilo IEEE — sem trocar sozinho, para o usuário decidir.
 */
export function FormattingPanel({ draft, legacyApa, onChange }: FormattingPanelProps) {
  const suggestIeee = draft.template === 'artigo' && draft.articleLayout === 'ieee';
  const example = CITATION_EXAMPLES[draft.citationStyle] ?? CITATION_EXAMPLES.abnt!;

  return (
    <div className="settings-stack">
      <div className="settings-grid">
        <div className="settings-citation">
          <Select
            label={t('Estilo de citação')}
            hint={t('A troca vale para todas as citações do projeto, no editor e no PDF.')}
            value={draft.citationStyle}
            onChange={(event) => onChange({ citationStyle: event.target.value as CitationStyle })}
            options={CITATION_STYLE_OPTIONS}
          />
          <p className="settings-citation__example" aria-live="polite">
            {t('No texto:')} <span>{example.parenthetical}</span> {t('ou')} <span>{example.narrative}</span>
          </p>
        </div>
        <Select
          label={t('Tamanho da fonte')}
          value={String(draft.fontSize)}
          onChange={(event) =>
            onChange({ fontSize: Number(event.target.value) as DocumentSettings['fontSize'] })
          }
          options={[
            { value: '10', label: '10 pt' },
            { value: '11', label: '11 pt' },
            { value: '12', label: '12 pt' },
          ]}
        />
        <Select
          label={t('Espaçamento entre linhas')}
          value={String(draft.lineSpacing)}
          onChange={(event) =>
            onChange({ lineSpacing: Number(event.target.value) as DocumentSettings['lineSpacing'] })
          }
          options={[
            { value: '1', label: t('Simples (1,0)') },
            { value: '1.5', label: t('Um e meio (1,5)') },
            { value: '2', label: t('Duplo (2,0)') },
          ]}
        />
        <Select
          label={t('Papel')}
          value={draft.paper}
          onChange={(event) =>
            onChange({ paper: event.target.value as DocumentSettings['paper'] })
          }
          options={[
            { value: 'a4', label: t('A4 (210 × 297 mm)') },
            { value: 'letter', label: t('Carta (216 × 279 mm)') },
          ]}
        />
      </div>

      {suggestIeee && draft.citationStyle !== 'ieee' ? (
        <div className="settings-suggestion" role="status">
          <Info size={17} aria-hidden="true" />
          <p>
            {t('O layout IEEE usa citações numéricas entre colchetes. O estilo ABNT continua valendo, mas o PDF fica mais próximo das normas IEEE com o estilo IEEE.')}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onChange({ citationStyle: 'ieee' })}
          >
            {t('Usar IEEE')}
          </Button>
        </div>
      ) : null}

      {legacyApa ? (
        <p className="settings-note">
          {t('Este projeto usava o estilo APA, que não é mais oferecido. Ao salvar, o documento passa a usar ABNT.')}
        </p>
      ) : null}

      <div className="settings-section">
        <div className="settings-section__heading">
          <h3 className="settings-section__title">{t('Blocos de código')}</h3>
          <InfoTip label={t('Sobre os blocos de código')}>
            {t('O tema escolhe as cores do realce, no editor e no PDF. Todos os temas são para fundo claro: o documento continua legível quando impresso em preto e branco.')}
          </InfoTip>
        </div>
        <CodeThemePicker
          value={draft.codeTheme}
          onChange={(codeTheme) => onChange({ codeTheme })}
        />
      </div>
    </div>
  );
}
