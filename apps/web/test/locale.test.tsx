import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { setLocaleResolver } from '@editmytex/shared';
import { detectBrowserLocale, migrateLegacyStorage, uiLocale } from '../src/i18n/locale';
import { commandGroupLabel } from '../src/commands/search';
import { formatRelativeDate } from '../src/lib/format';

afterEach(() => setLocaleResolver(() => uiLocale()));

describe('idioma da interface no navegador', () => {
  it('copia os dados salvos com o nome antigo sem apagar nem sobrescrever', () => {
    const storage = window.sessionStorage;
    storage.clear();
    storage.setItem('acadoc-painel', 'imagens');
    storage.setItem('acadoc-tema', 'escuro');
    storage.setItem('editmytex-tema', 'claro');
    storage.setItem('outra-chave', '1');

    migrateLegacyStorage(storage);

    expect(storage.getItem('editmytex-painel')).toBe('imagens');
    expect(storage.getItem('editmytex-tema')).toBe('claro');
    expect(storage.getItem('acadoc-painel')).toBe('imagens');
    expect(storage.getItem('editmytex-outra-chave')).toBeNull();
    storage.clear();
  });

  it('escolhe português se o navegador o aceita, senão inglês', () => {
    expect(detectBrowserLocale(['en-US', 'pt-BR'])).toBe('pt-BR');
    expect(detectBrowserLocale(['pt-PT'])).toBe('pt-BR');
    expect(detectBrowserLocale(['en-GB'])).toBe('en');
    expect(detectBrowserLocale(['es-ES', 'fr'])).toBe('en');
    expect(detectBrowserLocale([])).toBe('pt-BR');
  });

  it('os testes rodam em português', () => {
    expect(uiLocale()).toBe('pt-BR');
  });

  it('mostra os textos em inglês quando o idioma é inglês', () => {
    setLocaleResolver(() => 'en');
    expect(commandGroupLabel('Inserir')).toBe('Insert');
    const now = Date.parse('2026-03-20T12:00:00Z');
    expect(formatRelativeDate('2026-03-17T12:00:00Z', now)).toBe('3 days ago');
    expect(formatRelativeDate('2026-03-19T12:00:00Z', now)).toBe('1 day ago');
    render(<p>{formatRelativeDate('2026-03-06T12:00:00Z', now)}</p>);
    expect(screen.getByText('2 weeks ago')).toBeInTheDocument();
  });
});
