import { Spinner } from '../ui';
import { t } from '@editmytex/shared';

/** Indicador de carregamento dentro de um painel lateral. */
export function PanelLoading({ label = t('Carregando…') }: { label?: string }) {
  return (
    <p className="panel-empty panel-loading">
      <Spinner size="sm" label={label} />
      {label}
    </p>
  );
}
