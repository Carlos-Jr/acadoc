/**
 * Rota de retorno guardada em `/login?voltar=...`.
 *
 * Só aceita caminhos internos absolutos: protocolos, endereços externos e a
 * própria tela de login voltam para a página inicial (raiz).
 */
export function safeReturnPath(value: string | null | undefined): string {
  if (!value) return '/';
  if (!value.startsWith('/') || value.startsWith('//')) return '/';
  if (value.startsWith('/login')) return '/';
  return value;
}

/** Monta o endereço do login preservando a rota atual. */
export function loginPathWithReturn(pathname: string, search = ''): string {
  const target = `${pathname}${search}`;
  if (!target || target === '/' || target.startsWith('/login')) return '/login';
  return `/login?voltar=${encodeURIComponent(target)}`;
}
