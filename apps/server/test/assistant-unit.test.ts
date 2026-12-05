import { describe, expect, it } from 'vitest';

import { buildChatSystemPrompt } from '../src/assistant/chat-prompts.js';
import { createFieldExtractor, decodeJsonStringPrefix } from '../src/assistant/json-stream.js';
import { countMarkers, markersKnown, markersPreserved } from '../src/assistant/markers.js';
import { AssistantRateLimiter } from '../src/assistant/rate-limit.js';
import { getAssistantConfig } from '../src/assistant/config.js';
import { apiKeyHint, decryptSecret, encryptSecret } from '../src/assistant/crypto.js';
import {
  prepareVisionImage,
  visionDataUrl,
  VISION_MAX_BYTES,
} from '../src/assistant/image.js';
import { normalizeBaseUrl } from '../src/assistant/settings.js';
import { parseModelResponse, stripCodeFences } from '../src/assistant/json.js';
import { isValidLatex, stripLatexDelimiters } from '../src/assistant/latex.js';
import { PNG_1X1 } from './helpers.js';

describe('marcadores ⟦n⟧', () => {
  it('conta ocorrências repetidas', () => {
    expect([...countMarkers('a ⟦1⟧ b ⟦2⟧ c ⟦1⟧')]).toEqual([
      ['1', 2],
      ['2', 1],
    ]);
  });

  it('exige o mesmo multiconjunto na edição', () => {
    expect(markersPreserved('a ⟦1⟧ b ⟦2⟧', 'A ⟦2⟧ B ⟦1⟧')).toBe(true);
    expect(markersPreserved('a ⟦1⟧ b ⟦2⟧', 'A ⟦1⟧ B')).toBe(false);
    expect(markersPreserved('a ⟦1⟧', 'A ⟦1⟧ ⟦1⟧')).toBe(false);
    expect(markersPreserved('a ⟦1⟧', 'A ⟦3⟧')).toBe(false);
  });

  it('na continuação aceita apenas marcadores já conhecidos', () => {
    expect(markersKnown('texto ⟦1⟧', 'continuação sem marcador')).toBe(true);
    expect(markersKnown('texto ⟦1⟧', 'continuação com ⟦1⟧')).toBe(true);
    expect(markersKnown('texto ⟦1⟧', 'continuação com ⟦2⟧')).toBe(false);
  });
});

describe('extração incremental do JSON', () => {
  it('decodifica o campo principal mesmo recebendo um caractere por vez', () => {
    const expected = 'Olá "mundo" ⟦1⟧\nsegunda linha';
    const raw = JSON.stringify({ text: expected, explanation: 'Ajuste.' });
    const extractor = createFieldExtractor('text');

    let output = '';
    for (const character of raw) {
      output += extractor.feed(character);
    }

    expect(output).toBe(expected);
  });

  it('não emite texto parcial de escape incompleto', () => {
    const extractor = createFieldExtractor('caption');
    expect(extractor.feed('{"caption":"Linha')).toBe('Linha');
    expect(extractor.feed(' um\\')).toBe(' um');
    expect(extractor.feed('nTexto"}')).toBe('\nTexto');
  });

  it('ignora conteúdo antes do campo principal', () => {
    const extractor = createFieldExtractor('latex');
    expect(extractor.feed('{"explanation":"x","latex":"a^2 + b^2"}')).toBe('a^2 + b^2');
  });

  it('não confunde o nome do campo escapado dentro da explicação', () => {
    const raw = JSON.stringify({
      explanation: 'Use o campo "latex": para a fórmula.',
      latex: 'a^2 + b^2',
    });
    const extractor = createFieldExtractor('latex');
    expect(extractor.feed(raw)).toBe('a^2 + b^2');
  });

  it('decodifica escapes JSON', () => {
    expect(decodeJsonStringPrefix('a\\"b\\\\c\\u00e9')).toBe('a"b\\cé');
  });
});

describe('resposta do modelo', () => {
  it('remove cercas de código e texto ao redor do objeto', () => {
    expect(stripCodeFences('```json\n{"text":"ok"}\n```')).toBe('{"text":"ok"}');
    expect(parseModelResponse('Segue: {"text":"ok","explanation":null} fim', 'edit')).toEqual({
      field: 'text',
      value: 'ok',
      explanation: null,
    });
  });

  it('normaliza legenda ABNT', () => {
    expect(
      parseModelResponse(
        '{"caption":"Figura 2 – Arquitetura do sistema.","explanation":"Legenda."}',
        'caption',
      ).value,
    ).toBe('Arquitetura do sistema');
  });

  it('remove delimitadores do LaTeX', () => {
    expect(
      parseModelResponse('{"latex":"$$E = mc^2$$","explanation":""}', 'equation').value,
    ).toBe('E = mc^2');
    expect(stripLatexDelimiters('\\[a+b\\]')).toBe('a+b');
  });

  it('rejeita resposta sem o campo esperado', () => {
    expect(() => parseModelResponse('{"caption":"x"}', 'edit')).toThrow(/campo "text"/);
    expect(() => parseModelResponse('não é json', 'caption')).toThrow(/JSON válido/);
  });
});

describe('validação de LaTeX', () => {
  it('aceita expressões comuns do amsmath', () => {
    expect(isValidLatex('\\frac{a}{b} + \\sum_{i=1}^{n} x_i')).toBe(true);
    expect(isValidLatex('E = mc^2')).toBe(true);
  });

  it('recusa expressões inválidas e vazias', () => {
    expect(isValidLatex('\\frac{1}{')).toBe(false);
    expect(isValidLatex('   ')).toBe(false);
  });
});

describe('configuração do Assistente', () => {
  it('usa os padrões quando o ambiente está vazio', () => {
    const config = getAssistantConfig({} as NodeJS.ProcessEnv);
    expect(config).toMatchObject({
      enabled: true,
      apiKey: null,
      baseUrl: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      visionModel: 'deepseek-flash',
      ratePerHour: 60,
    });
  });

  it('lê e normaliza as variáveis de ambiente', () => {
    const config = getAssistantConfig({
      DEEPSEEK_API_KEY: ' chave ',
      DEEPSEEK_BASE_URL: 'https://exemplo.test/v1/',
      DEEPSEEK_MODEL: 'modelo-texto',
      DEEPSEEK_VISION_MODEL: 'modelo-visao',
      ASSISTANT_RATE_PER_HOUR: '12',
    } as NodeJS.ProcessEnv);
    expect(config).toMatchObject({
      enabled: true,
      apiKey: 'chave',
      baseUrl: 'https://exemplo.test/v1',
      model: 'modelo-texto',
      visionModel: 'modelo-visao',
      ratePerHour: 12,
    });
  });
});

describe('criptografia da chave da API', () => {
  it('faz ida e volta com IV aleatório e detecta segredo errado', () => {
    const secret = 'segredo-do-servidor';
    const first = encryptSecret(secret, 'sk-teste-1234');
    const second = encryptSecret(secret, 'sk-teste-1234');

    expect(first).not.toBe(second);
    expect(first.startsWith('v1.')).toBe(true);
    expect(decryptSecret(secret, first)).toBe('sk-teste-1234');
    expect(() => decryptSecret('outro-segredo', first)).toThrow();
  });

  it('mostra apenas os 3 primeiros e os 4 últimos caracteres', () => {
    expect(apiKeyHint('sk-abcdefgh9876')).toBe('sk-…9876');
  });
});

describe('preparação da imagem para o modelo de visão', () => {
  it('aceita PNG e monta a data URL com o mime correto', async () => {
    const result = await prepareVisionImage({ data: PNG_1X1, mimeType: 'image/png' });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(visionDataUrl(result.image)).toBe(
      `data:image/png;base64,${PNG_1X1.toString('base64')}`,
    );
  });

  it('cai no fallback quando o formato não é aceito', async () => {
    const result = await prepareVisionImage({
      data: Buffer.from('conteúdo qualquer'),
      mimeType: 'text/plain',
    });
    expect(result).toEqual({ ok: false, reason: 'unsupported' });
  });

  it('recusa imagens acima de 8 MB', async () => {
    const big = Buffer.concat([PNG_1X1, Buffer.alloc(VISION_MAX_BYTES)]);
    const result = await prepareVisionImage({ data: big, mimeType: 'image/png' });
    expect(result).toEqual({ ok: false, reason: 'too_large' });
  });

  it('cai no fallback quando a conversão do SVG não é possível', async () => {
    const result = await prepareVisionImage({
      data: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>'),
      mimeType: 'image/svg+xml',
      rsvgConvertBin: '/caminho/inexistente/rsvg-convert',
    });
    expect(result).toEqual({ ok: false, reason: 'conversion_failed' });
  });

  it('normaliza a URL base do endpoint', () => {
    expect(normalizeBaseUrl(' https://api.exemplo.test/v1/// ')).toBe(
      'https://api.exemplo.test/v1',
    );
  });
});

describe('prompt do chat do Assistente', () => {
  const prompt = buildChatSystemPrompt(
    {
      language: 'pt-BR',
      template: 'dissertacao',
      documentTitle: 'Dissertação',
      chapterTitle: 'Introdução',
    },
    {
      chapterId: 'cap-1',
      selection: 'Texto selecionado.',
      placeholders: {},
      before: '',
      after: '',
    },
  );

  it('explica que inserir_citacao e marcar_sigla são aplicadas direto no capítulo', () => {
    expect(prompt).toContain(
      'inserir_citacao: insere citação das chaves da bibliografia no cursor (ou ao fim da seleção)',
    );
    expect(prompt).toContain('É aplicada direto no capítulo aberto, sem pedir confirmação');
    expect(prompt).toContain('Também é aplicada direto no capítulo aberto, sem pedir confirmação');
    expect(prompt).toContain('Ctrl+Z desfaz');
  });

  it('explica como escrever fórmulas e expoentes para o editor', () => {
    expect(prompt).toContain('Fórmula em linha: escreva o LaTeX entre cifrões, $…$');
    expect(prompt).toContain('$\\mathrm{min}^{-1}$');
    expect(prompt).toContain('NUNCA escreva ^-1, ^{-1} ou _2 soltos no texto');
    expect(prompt).toContain('ver_erro_compilacao');
    // Sem anexo, o prompt não traz o documento.
    expect(prompt).not.toContain('<texto_anexado>\n');
  });

  const promptWith = (attachment: Parameters<typeof buildChatSystemPrompt>[0]['attachment']) =>
    buildChatSystemPrompt(
      {
        language: 'pt-BR',
        template: 'dissertacao',
        documentTitle: 'Dissertação',
        chapterTitle: 'Introdução',
        attachment,
      },
      { chapterId: 'cap-1', selection: '', placeholders: {}, before: '', after: '' },
    );

  it('anexa a parte escolhida e o último erro quando o usuário pede', () => {
    const withDocument = promptWith({
      description: 'o documento inteiro',
      document: '=== 1. capítulo "Introdução" (id: cap-1; entra no PDF) ===\nTexto com min⁻¹.',
      omitted: ['Anexo grande'],
      truncated: false,
      compileErrorRequested: true,
      compileError: { situacao: 'erro', mensagem: 'O caractere "⁻" não pôde ser representado.' },
    });
    expect(withDocument).toContain('O usuário anexou a este pedido o documento inteiro.');
    expect(withDocument).toContain('<texto_anexado>\n');
    expect(withDocument).toContain('Texto com min⁻¹.');
    expect(withDocument).toContain('não couberam no anexo (use ler_capitulo): "Anexo grande"');
    expect(withDocument).toContain('<ultimo_erro_de_compilacao>\n');
    expect(withDocument).toContain('O caractere \\"⁻\\" não pôde ser representado.');
  });

  it('anexa só a seção, sem o erro do PDF quando ele não foi pedido', () => {
    const onlySection = promptWith({
      description: 'a seção "Membranas" do capítulo "Metodologia"',
      document: 'Taxa de 1,0 min⁻¹.',
      omitted: [],
      truncated: false,
      compileErrorRequested: false,
      compileError: null,
    });
    expect(onlySection).toContain('anexou a este pedido a seção "Membranas" do capítulo "Metodologia"');
    expect(onlySection).not.toContain('<ultimo_erro_de_compilacao>\n');

    const onlyError = promptWith({
      description: null,
      document: '',
      omitted: [],
      truncated: false,
      compileErrorRequested: true,
      compileError: null,
    });
    expect(onlyError).not.toContain('<texto_anexado>\n');
    expect(onlyError).toContain('(a última geração do PDF não falhou)');
  });

  it('reserva o aceite do usuário para propor_texto', () => {
    expect(prompt).toContain('É a ÚNICA ferramenta que espera o aceite do usuário');
    expect(prompt).toContain(
      'NUNCA diga que inserir_citacao ou marcar_sigla dependem do aceite do usuário',
    );
    expect(prompt).not.toContain('alterações no texto dependem da confirmação do usuário');
    expect(prompt).not.toContain('quem aplica é o navegador, com o aceite do usuário');
  });
});

describe('limite de uso', () => {
  it('permite até o limite e informa quando liberar', () => {
    let now = 1_000_000;
    const limiter = new AssistantRateLimiter(2, () => now);

    expect(limiter.consume('u1').allowed).toBe(true);
    now += 1_000;
    expect(limiter.consume('u1').allowed).toBe(true);

    const blocked = limiter.consume('u1');
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(3_599);

    now += 60 * 60 * 1000;
    expect(limiter.consume('u1').allowed).toBe(true);
  });

  it('separa usuários', () => {
    const limiter = new AssistantRateLimiter(1);
    expect(limiter.consume('a').allowed).toBe(true);
    expect(limiter.consume('a').allowed).toBe(false);
    expect(limiter.consume('b').allowed).toBe(true);
  });
});
