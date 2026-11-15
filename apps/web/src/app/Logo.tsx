import { BookOpen } from 'lucide-react';
import { Link } from 'react-router';

export function Logo({ link = true }: { link?: boolean }) {
  const content = (
    <>
      <span className="logo__mark" aria-hidden="true">
        <BookOpen size={28} strokeWidth={1.8} />
      </span>
      <span className="logo__text">Acadoc</span>
    </>
  );

  if (!link) return <div className="logo">{content}</div>;
  return (
    <Link className="logo" to="/" aria-label="Acadoc — ir para a lista de projetos">
      {content}
    </Link>
  );
}
