import { Spinner } from '../ui';

/** Indicador de carregamento dentro de um painel lateral. */
export function PanelLoading({ label = 'Carregando…' }: { label?: string }) {
  return (
    <p className="panel-empty panel-loading">
      <Spinner size="sm" label={label} />
      {label}
    </p>
  );
}
