import type { CitationStyle, DocumentSettings } from '@acadoc/shared';
import { Info } from 'lucide-react';
import { Button, Select } from '../../ui';

/** Estilos oferecidos na interface. O APA não é mais oferecido. */
export const CITATION_STYLE_OPTIONS: Array<{ value: CitationStyle; label: string }> = [
  { value: 'abnt', label: 'ABNT (padrão, recomendado)' },
  { value: 'ieee', label: 'IEEE (artigos internacionais)' },
];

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

  return (
    <div className="settings-stack">
      <div className="settings-grid">
        <Select
          label="Estilo de citação"
          value={draft.citationStyle}
          onChange={(event) => onChange({ citationStyle: event.target.value as CitationStyle })}
          options={CITATION_STYLE_OPTIONS}
        />
        <Select
          label="Tamanho da fonte"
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
          label="Espaçamento entre linhas"
          value={String(draft.lineSpacing)}
          onChange={(event) =>
            onChange({ lineSpacing: Number(event.target.value) as DocumentSettings['lineSpacing'] })
          }
          options={[
            { value: '1', label: 'Simples (1,0)' },
            { value: '1.5', label: 'Um e meio (1,5)' },
            { value: '2', label: 'Duplo (2,0)' },
          ]}
        />
        <Select
          label="Papel"
          value={draft.paper}
          onChange={(event) =>
            onChange({ paper: event.target.value as DocumentSettings['paper'] })
          }
          options={[
            { value: 'a4', label: 'A4 (210 × 297 mm)' },
            { value: 'letter', label: 'Carta (216 × 279 mm)' },
          ]}
        />
      </div>

      {suggestIeee && draft.citationStyle !== 'ieee' ? (
        <div className="settings-suggestion" role="status">
          <Info size={17} aria-hidden="true" />
          <p>
            O layout IEEE usa citações numéricas entre colchetes. O estilo ABNT continua valendo,
            mas o PDF fica mais próximo das normas IEEE com o estilo IEEE.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onChange({ citationStyle: 'ieee' })}
          >
            Usar IEEE
          </Button>
        </div>
      ) : null}

      {legacyApa ? (
        <p className="settings-note">
          Este projeto usava o estilo APA, que não é mais oferecido. Ao salvar, o documento passa a
          usar ABNT.
        </p>
      ) : null}

      <p className="settings-note">
        Essas opções valem para todo o documento e são aplicadas na geração do PDF.
      </p>
    </div>
  );
}
