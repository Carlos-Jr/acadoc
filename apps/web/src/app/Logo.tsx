import { BookOpen } from 'lucide-react';
import { Link } from 'react-router';
import { t } from '@editmytex/shared';

export interface LogoProps {
  link?: boolean;
  /** Tamanho do ícone em pixels; o texto acompanha. */
  size?: 'sm' | 'md';
}

/**
 * Logotipo do editMytex. O tamanho compacto é o do cabeçalho do editor, que tem
 * altura reduzida; a tela de login usa o tamanho maior.
 */
export function Logo({ link = true, size = 'sm' }: LogoProps) {
  const content = (
    <>
      <span className="logo__mark" aria-hidden="true">
        <BookOpen size={size === 'md' ? 28 : 20} strokeWidth={size === 'md' ? 1.8 : 1.9} />
      </span>
      <span className={['logo__text', size === 'md' ? 'logo__text--md' : ''].filter(Boolean).join(' ')}>
        editMytex
      </span>
    </>
  );

  if (!link) return <div className="logo">{content}</div>;
  return (
    <Link className="logo" to="/" aria-label={t('editMytex — ir para a lista de projetos')}>
      {content}
    </Link>
  );
}
