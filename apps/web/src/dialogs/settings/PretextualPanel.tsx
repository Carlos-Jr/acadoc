import type { PretextualElements } from '@acadoc/shared';
import { TextArea, TextField } from '../../ui';

export interface PretextualPanelProps {
  value: PretextualElements;
  /** Erro do autor da epígrafe (preenchida sem autor). */
  epigraphAuthorError?: string;
  onChange: (patch: Partial<PretextualElements>) => void;
}

function CharCounter({ count }: { count: number }) {
  return (
    <span className="char-counter">
      {count} {count === 1 ? 'caractere' : 'caracteres'}
    </span>
  );
}

/** Dedicatória, agradecimentos e epígrafe — elementos opcionais do PDF. */
export function PretextualPanel({ value, epigraphAuthorError, onChange }: PretextualPanelProps) {
  return (
    <div className="settings-stack">
      <p className="settings-note">
        Estes elementos só aparecem no PDF quando preenchidos. Eles entram depois da folha de
        rosto, antes do resumo, e não recebem número de página.
      </p>

      <div className="pretextual-field">
        <TextArea
          label="Dedicatória"
          rows={3}
          placeholder="Ex.: Aos meus pais, pelo apoio em cada etapa."
          hint="Homenagem curta e pessoal, com poucas linhas."
          value={value.dedication}
          onChange={(event) => onChange({ dedication: event.target.value })}
        />
        <CharCounter count={value.dedication.length} />
      </div>

      <div className="pretextual-field">
        <TextArea
          label="Agradecimentos"
          rows={6}
          placeholder="Ex.: Agradeço à instituição e ao orientador pelo acompanhamento durante a pesquisa."
          hint="Texto livre para reconhecer pessoas e instituições que contribuíram com o trabalho."
          value={value.acknowledgments}
          onChange={(event) => onChange({ acknowledgments: event.target.value })}
        />
        <CharCounter count={value.acknowledgments.length} />
      </div>

      <div className="pretextual-field">
        <TextArea
          label="Epígrafe"
          rows={3}
          placeholder="Ex.: A ciência é o que sabemos; a filosofia é o que não sabemos."
          hint="Frase que abre o trabalho. O autor da frase é obrigatório quando a epígrafe é preenchida."
          value={value.epigraph}
          onChange={(event) => onChange({ epigraph: event.target.value })}
        />
        <CharCounter count={value.epigraph.length} />
      </div>

      <TextField
        label="Autor da epígrafe"
        placeholder="Ex.: Bertrand Russell"
        hint="Quem disse a frase da epígrafe."
        value={value.epigraphAuthor}
        error={epigraphAuthorError}
        onChange={(event) => onChange({ epigraphAuthor: event.target.value })}
      />
    </div>
  );
}
