import { Spinner } from '../ui';

export function LoadingScreen({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div className="loading-screen">
      <Spinner label={label} />
      <p>{label}</p>
    </div>
  );
}
