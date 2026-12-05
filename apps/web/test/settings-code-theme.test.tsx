import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  defaultSettings,
  type ChapterSummary,
  type CodeTheme,
  type DocumentSettings,
  type Project,
} from '@editmytex/shared';
import { SettingsDialog } from '../src/dialogs/SettingsDialog';
import { ToastProvider } from '../src/ui';
import { prepareDraft, prepareSettingsForSave } from '../src/dialogs/settings/save';
import { CODE_THEME_OPTIONS } from '../src/lib/codeThemes';

const chapters: ChapterSummary[] = [];

function buildSettings(codeTheme?: CodeTheme): DocumentSettings {
  const settings = defaultSettings('tcc', 'Meu trabalho');
  return codeTheme ? { ...settings, codeTheme } : { ...settings, codeTheme: undefined as never };
}

function buildProject(settings: DocumentSettings): Project {
  return {
    id: 'p1',
    title: 'Meu trabalho',
    template: settings.template,
    updatedAt: '2024-01-01T00:00:00.000Z',
    role: 'owner',
    ownerName: 'Ana',
    createdAt: '2024-01-01T00:00:00.000Z',
    settings,
  };
}

function renderDialog(settings: DocumentSettings, onClose = () => undefined) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <SettingsDialog
          open
          project={buildProject(settings)}
          chapters={chapters}
          initialTab="formatacao"
          onClose={onClose}
        />
      </ToastProvider>
    </QueryClientProvider>,
  );
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('tema dos blocos de código nas configurações', () => {
  it('oferece os seis temas com pré-visualização em HTML e CSS', () => {
    renderDialog(buildSettings('monochrome'));

    const radios = screen.getAllByRole('radio');
    expect(radios.map((radio) => radio.getAttribute('value'))).toEqual(
      CODE_THEME_OPTIONS.map((option) => option.value),
    );
    expect(screen.getByRole('radio', { name: 'Preto e branco' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Tons de cinza' })).not.toBeChecked();

    const previews = document.querySelectorAll('.code-preview');
    expect(previews).toHaveLength(CODE_THEME_OPTIONS.length);
    for (const preview of previews) {
      // A pré-visualização é HTML com as mesmas classes do editor, sem SVG.
      expect(preview.querySelector('svg')).toBeNull();
      expect(preview.querySelector('.hljs-keyword')?.textContent).toBe('def');
      expect(preview.querySelector('.hljs-comment')?.textContent).toContain('# média');
    }
    expect(previews[0]).toHaveClass('code-theme-monochrome');
    expect(previews[2]).toHaveClass('code-theme-pygments');
  });

  it('marca o tema escolhido e salva em settings.codeTheme', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn<typeof fetch>();
    let saved: Record<string, unknown> | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      if (String(input).endsWith('/settings') && init?.method === 'PUT') {
        saved = JSON.parse(String(init.body)) as Record<string, unknown>;
        return jsonResponse({ project: buildProject(buildSettings('tango')) });
      }
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      renderDialog(buildSettings('monochrome'));

      await user.click(screen.getByRole('radio', { name: 'Tango' }));
      expect(screen.getByRole('radio', { name: 'Tango' })).toBeChecked();
      expect(screen.getByRole('radio', { name: 'Preto e branco' })).not.toBeChecked();

      await user.click(screen.getByRole('button', { name: 'Salvar configurações' }));

      await waitFor(() => expect(saved).not.toBeNull());
      expect(saved).toMatchObject({ codeTheme: 'tango' });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('tema dos blocos de código em projetos antigos', () => {
  it('assume "Preto e branco" quando o projeto não tem o campo', () => {
    const draft = prepareDraft(buildSettings());
    expect(draft.codeTheme).toBe('monochrome');
  });

  it('descarta um tema desconhecido ao salvar', () => {
    const settings = { ...buildSettings(), codeTheme: 'neon' as CodeTheme };
    expect(prepareSettingsForSave(prepareDraft(settings)).codeTheme).toBe('monochrome');
  });

  it('mantém o tema escolhido ao reabrir as configurações', () => {
    expect(prepareDraft(buildSettings('kate')).codeTheme).toBe('kate');
  });
});
