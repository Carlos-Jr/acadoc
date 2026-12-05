/**
 * Avatares das outras pessoas no cabeçalho: até três iniciais na cor de cada
 * uma e "+N" para o restante. A dica mostra o nome e o capítulo em que a pessoa
 * está.
 */
import type { PresenceUser } from '@editmytex/shared';
import { presenceInitials } from './avatar';
import { t } from '@editmytex/shared';

export interface PresenceAvatarsProps {
  others: PresenceUser[];
  /** Título do capítulo onde a pessoa está; `null` para quem não está em nenhum. */
  chapterTitle?: (chapterId: string | null) => string | null;
  max?: number;
}

export function PresenceAvatars({
  others,
  chapterTitle,
  max = 3,
}: PresenceAvatarsProps) {
  if (others.length === 0) return null;

  const shown = others.slice(0, max);
  const hidden = others.slice(max);
  const describe = (user: PresenceUser): string => {
    const chapter = chapterTitle?.(user.chapterId) ?? null;
    return chapter ? `${user.displayName} — ${chapter}` : user.displayName;
  };

  return (
    <span
      className="presence-avatars"
      role="group"
      aria-label={t('Outras pessoas no projeto: {0}', { 0: others.map(describe).join('; ') })}
    >
      {shown.map((user) => {
        const label = describe(user);
        return (
          <span
            key={user.sessionKey}
            className="presence-avatar"
            style={{ background: user.color }}
            title={label}
            aria-label={label}
          >
            {presenceInitials(user.displayName)}
          </span>
        );
      })}
      {hidden.length > 0 ? (
        <span
          className="presence-avatar presence-avatar--more"
          title={hidden.map(describe).join('; ')}
          aria-label={t('Mais {length} {0}', { length: hidden.length, 0: hidden.length === 1 ? t('pessoa') : t('pessoas') })}
        >
          +{hidden.length}
        </span>
      ) : null}
    </span>
  );
}
