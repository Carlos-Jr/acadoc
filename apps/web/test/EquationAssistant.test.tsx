import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EquationDialog } from '../src/dialogs/EquationDialog';
import { resetAssistantStatus } from '../src/assistant/status';
import { useProjectData } from '../src/editor/projectStore';

function sseResponse(frames: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(encoder.encode(frame));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

function latexStream(latex: string): Response {
  return sseResponse([
    `data: ${JSON.stringify({ delta: latex })}\n\n`,
    `data: ${JSON.stringify({
      done: true,
      suggestion: { kind: 'latex', latex, explanation: 'Fórmula gerada.' },
    })}\n\n`,
  ]);
}

interface FetchPlan {
  enabled: boolean;
  assistant?: () => Response;
}

function installFetch(plan: FetchPlan) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith('/api/assistant/status')) {
      return new Response(JSON.stringify({ enabled: plan.enabled }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    if (url.endsWith('/api/projects/proj-1/assistant') && plan.assistant) {
      return plan.assistant();
    }
    return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

beforeEach(() => {
  resetAssistantStatus();
  useProjectData.setState({ projectId: 'proj-1', chapterId: 'cap-1' });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('EquationDialog — seção "Descrever em palavras"', () => {
  it('não aparece quando o Assistente está desabilitado', async () => {
    installFetch({ enabled: false });
    render(
      <EquationDialog open mode="insert" onClose={() => undefined} onSubmit={() => undefined} />,
    );

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        '/api/assistant/status',
        expect.objectContaining({ credentials: 'include' }),
      );
    });
    expect(screen.queryByRole('button', { name: /Descrever em palavras/ })).not.toBeInTheDocument();
  });

  it('gera a fórmula a partir da descrição e permite usar o LaTeX no MathLive', async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch({
      enabled: true,
      assistant: () => latexStream('\\int_0^\\infty e^{-x^2}\\,dx'),
    });

    render(
      <EquationDialog open mode="insert" onClose={() => undefined} onSubmit={() => undefined} />,
    );

    const toggle = await screen.findByRole('button', { name: /Descrever em palavras/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await user.type(
      screen.getByLabelText('Descreva a fórmula'),
      'integral de 0 a infinito de e elevado a menos x ao quadrado',
    );
    await user.click(screen.getByRole('button', { name: 'Gerar fórmula' }));

    expect(await screen.findByText('Fórmula gerada.')).toBeInTheDocument();
    expect(document.querySelector('.katex')).not.toBeNull();

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    const call = fetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/api/projects/proj-1/assistant'),
    );
    expect(call).toBeDefined();
    const body = JSON.parse(String((call?.[1] as RequestInit | undefined)?.body ?? '{}')) as {
      mode: string;
      instruction: string;
      chapterId: string;
    };
    expect(body.mode).toBe('equation');
    expect(body.instruction).toBe('integral de 0 a infinito de e elevado a menos x ao quadrado');
    expect(body.chapterId).toBe('cap-1');

    await user.click(screen.getByRole('button', { name: 'Usar esta fórmula' }));

    const field = screen.getByLabelText('Expressão da equação') as unknown as { value: string };
    expect(field.value).toBe('\\int_0^\\infty e^{-x^2}\\,dx');
  });

  it('pede uma descrição antes de chamar o Assistente', async () => {
    const user = userEvent.setup();
    const fetchMock = installFetch({ enabled: true, assistant: () => latexStream('x^2') });

    render(
      <EquationDialog open mode="insert" onClose={() => undefined} onSubmit={() => undefined} />,
    );

    await user.click(await screen.findByRole('button', { name: /Descrever em palavras/ }));
    await user.click(screen.getByRole('button', { name: 'Gerar fórmula' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Descreva a fórmula em palavras.');
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).endsWith('/assistant')),
    ).toBe(false);
  });
});
