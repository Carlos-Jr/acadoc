import { t } from '@editmytex/shared';
interface SpinnerProps {
  size?: 'sm' | 'md';
  label?: string;
}

export function Spinner({ size = 'md', label = t('Carregando') }: SpinnerProps) {
  return <span className={`spinner spinner--${size}`} role="status" aria-label={label} />;
}
