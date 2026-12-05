import { Spinner } from '../ui';
import { t } from '@editmytex/shared';

export function LoadingScreen({ label = t('Carregando…') }: { label?: string }) {
  return (
    <div className="loading-screen">
      <Spinner label={label} />
      <p>{label}</p>
    </div>
  );
}
