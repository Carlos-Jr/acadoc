import type { PretextualElements } from '@editmytex/shared';
import { TextArea, TextField } from '../../ui';
import { t } from '@editmytex/shared';

export interface PretextualPanelProps {
  value: PretextualElements;
  /** Erro do autor da epígrafe (preenchida sem autor). */
  epigraphAuthorError?: string;
  onChange: (patch: Partial<PretextualElements>) => void;
}

function CharCounter({ count }: { count: number }) {
  return (
    <span className="char-counter">
      {count} {count === 1 ? t('caractere') : t('caracteres')}
    </span>
  );
}

/** Dedicatória, agradecimentos e epígrafe — elementos opcionais do PDF. */
export function PretextualPanel({ value, epigraphAuthorError, onChange }: PretextualPanelProps) {
  return (
    <div className="settings-stack">
      <div className="pretextual-field">
        <TextArea
          label={t('Dedicatória')}
          rows={3}
          placeholder={t('Ex.: Aos meus pais, pelo apoio em cada etapa.')}
          hint={t('Homenagem curta e pessoal, com poucas linhas.')}
          value={value.dedication}
          onChange={(event) => onChange({ dedication: event.target.value })}
        />
        <CharCounter count={value.dedication.length} />
      </div>

      <div className="pretextual-field">
        <TextArea
          label={t('Agradecimentos')}
          rows={6}
          placeholder={t('Ex.: Agradeço à instituição e ao orientador pelo acompanhamento durante a pesquisa.')}
          hint={t('Texto livre para reconhecer pessoas e instituições que contribuíram com o trabalho.')}
          value={value.acknowledgments}
          onChange={(event) => onChange({ acknowledgments: event.target.value })}
        />
        <CharCounter count={value.acknowledgments.length} />
      </div>

      <div className="pretextual-field">
        <TextArea
          label={t('Epígrafe')}
          rows={3}
          placeholder={t('Ex.: A ciência é o que sabemos; a filosofia é o que não sabemos.')}
          hint={t('Frase que abre o trabalho. O autor da frase é obrigatório quando a epígrafe é preenchida.')}
          value={value.epigraph}
          onChange={(event) => onChange({ epigraph: event.target.value })}
        />
        <CharCounter count={value.epigraph.length} />
      </div>

      <TextField
        label={t('Autor da epígrafe')}
        placeholder={t('Ex.: Bertrand Russell')}
        hint={t('Quem disse a frase da epígrafe.')}
        value={value.epigraphAuthor}
        error={epigraphAuthorError}
        onChange={(event) => onChange({ epigraphAuthor: event.target.value })}
      />
    </div>
  );
}
