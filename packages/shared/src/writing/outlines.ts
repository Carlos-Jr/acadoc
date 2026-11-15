import type { ChapterContent, DocNode, DocumentLanguage, TemplateId } from '../types.js';

/**
 * Estrutura guiada de um capítulo: título, seções sugeridas e nós `hint` com
 * orientações curtas de escrita. Os `hint` nunca são exportados para o PDF.
 */

/** Tipos de capítulo reconhecidos pelo título. */
export type OutlineChapter =
  | 'introduction'
  | 'review'
  | 'method'
  | 'results'
  | 'discussion'
  | 'conclusion';

export interface OutlineSectionSpec {
  title: string;
  hint: string;
}

export interface OutlineSpec {
  /** Orientação geral exibida logo abaixo do título do capítulo. */
  hint: string;
  sections: OutlineSectionSpec[];
}

interface ChapterContentSpec {
  hint: string;
  sections: OutlineSectionSpec[];
}

interface OutlineCatalog {
  chapters: Record<OutlineChapter, ChapterContentSpec>;
  /** Versão enxuta usada no template de artigo. */
  article: Record<OutlineChapter, ChapterContentSpec>;
}

const CATALOG_PT: OutlineCatalog = {
  chapters: {
    introduction: {
      hint:
        'A introdução leva o leitor do tema geral ao problema específico e termina com os objetivos e a organização do trabalho.',
      sections: [
        {
          title: 'Contextualização',
          hint:
            'Apresente o tema e o contexto, do geral para o específico, com apoio de referências recentes.',
        },
        {
          title: 'Problema de pesquisa',
          hint:
            'Enuncie a pergunta que o trabalho responde e explique por que ela ainda não está resolvida.',
        },
        {
          title: 'Objetivos',
          hint:
            'Escreva o objetivo geral em uma frase e liste os objetivos específicos em itens mensuráveis.',
        },
        {
          title: 'Justificativa',
          hint:
            'Mostre a relevância acadêmica e prática do trabalho e o que ele acrescenta à área.',
        },
        {
          title: 'Organização do trabalho',
          hint: 'Resuma em um parágrafo o que cada capítulo apresenta.',
        },
      ],
    },
    review: {
      hint:
        'A revisão situa o trabalho na literatura: apresente conceitos, compare estudos e termine apontando a lacuna.',
      sections: [
        {
          title: 'Conceitos fundamentais',
          hint:
            'Defina os conceitos essenciais com apoio de autores e fixe a terminologia usada no trabalho.',
        },
        {
          title: 'Trabalhos relacionados',
          hint:
            'Compare estudos próximos ao seu: o que cada um fez, quais métodos usou e como se diferencia.',
        },
        {
          title: 'Síntese e lacunas',
          hint:
            'Sintetize o que a literatura mostra e aponte a lacuna que o seu trabalho preenche.',
        },
      ],
    },
    method: {
      hint:
        'A metodologia descreve o caminho percorrido com detalhe suficiente para outra pessoa reproduzir o estudo.',
      sections: [
        {
          title: 'Caracterização da pesquisa',
          hint:
            'Classifique a pesquisa (abordagem, natureza e objetivo) e justifique as escolhas metodológicas.',
        },
        {
          title: 'Procedimentos',
          hint:
            'Descreva passo a passo como o estudo foi conduzido, incluindo etapas, período e participantes.',
        },
        {
          title: 'Instrumentos e dados',
          hint:
            'Explique instrumentos de coleta, fontes de dados, critérios de inclusão e aspectos éticos.',
        },
        {
          title: 'Análise',
          hint:
            'Explique como os dados foram analisados e quais métricas ou técnicas foram usadas.',
        },
      ],
    },
    results: {
      hint:
        'Apresente os resultados com evidências e discuta o que eles significam diante dos objetivos e da literatura.',
      sections: [
        {
          title: 'Apresentação dos resultados',
          hint:
            'Mostre os resultados com apoio de figuras e tabelas, sem interpretar ainda; destaque os achados principais.',
        },
        {
          title: 'Discussão',
          hint:
            'Interprete os resultados à luz da literatura e dos objetivos, concordando e contrastando com outros estudos.',
        },
        {
          title: 'Limitações',
          hint:
            'Reconheça as limitações do estudo e explique como elas afetam a interpretação dos resultados.',
        },
      ],
    },
    discussion: {
      hint:
        'A discussão interpreta os resultados, relaciona-os com a literatura e reconhece os limites do estudo.',
      sections: [
        {
          title: 'Apresentação dos resultados',
          hint:
            'Retome os achados principais em ordem de importância antes de interpretá-los.',
        },
        {
          title: 'Discussão',
          hint:
            'Interprete os resultados à luz da literatura e dos objetivos, concordando e contrastando com outros estudos.',
        },
        {
          title: 'Limitações',
          hint:
            'Reconheça as limitações do estudo e explique como elas afetam a interpretação dos resultados.',
        },
      ],
    },
    conclusion: {
      hint:
        'A conclusão retoma os objetivos, destaca as contribuições e aponta desdobramentos — sem introduzir resultados novos.',
      sections: [
        {
          title: 'Retomada dos objetivos',
          hint:
            'Retome cada objetivo e diga, em poucas linhas, o que foi alcançado.',
        },
        {
          title: 'Contribuições',
          hint:
            'Destaque as contribuições teóricas e práticas do trabalho para a área.',
        },
        {
          title: 'Trabalhos futuros',
          hint:
            'Sugira desdobramentos concretos e exequíveis para a pesquisa.',
        },
      ],
    },
  },
  article: {
    introduction: {
      hint:
        'Em um artigo, a introdução é curta: tema, problema, objetivo e contribuição em poucos parágrafos.',
      sections: [
        {
          title: 'Contextualização e problema',
          hint:
            'Apresente o tema e o problema de pesquisa em um ou dois parágrafos, com referências essenciais.',
        },
        {
          title: 'Objetivos e justificativa',
          hint:
            'Declare o objetivo e a contribuição esperada; justifique a relevância em poucas frases.',
        },
        {
          title: 'Organização do artigo',
          hint: 'Resuma em um parágrafo a estrutura das seções seguintes.',
        },
      ],
    },
    review: {
      hint:
        'A revisão de um artigo é objetiva: só os trabalhos que sustentam o problema e a lacuna.',
      sections: [
        {
          title: 'Trabalhos relacionados',
          hint:
            'Compare os estudos mais próximos e destaque diferenças de método e de resultados.',
        },
        {
          title: 'Síntese e lacunas',
          hint:
            'Em um parágrafo, sintetize o que se sabe e a lacuna que o artigo endereça.',
        },
      ],
    },
    method: {
      hint:
        'O método deve permitir a reprodução do estudo: materiais, procedimentos e análise em sequência.',
      sections: [
        {
          title: 'Procedimentos',
          hint:
            'Descreva o desenho do estudo e as etapas executadas, com período e participantes.',
        },
        {
          title: 'Dados e análise',
          hint:
            'Explique as fontes de dados, os instrumentos e as técnicas de análise utilizadas.',
        },
      ],
    },
    results: {
      hint:
        'Apresente as evidências e discuta o significado delas de forma direta, sem repetir a metodologia.',
      sections: [
        {
          title: 'Apresentação dos resultados',
          hint:
            'Mostre tabelas e figuras essenciais e destaque os achados que respondem ao objetivo.',
        },
        {
          title: 'Discussão',
          hint:
            'Relacione os achados com a literatura, aponte concordâncias, divergências e implicações.',
        },
      ],
    },
    discussion: {
      hint:
        'A discussão interpreta os achados e os compara com a literatura de forma direta.',
      sections: [
        {
          title: 'Apresentação dos resultados',
          hint: 'Retome os achados principais antes de interpretá-los.',
        },
        {
          title: 'Discussão',
          hint:
            'Relacione os achados com a literatura, aponte concordâncias, divergências e implicações.',
        },
      ],
    },
    conclusion: {
      hint:
        'A conclusão de um artigo é breve: objetivo alcançado, contribuição e trabalhos futuros.',
      sections: [
        {
          title: 'Conclusões',
          hint:
            'Retome o objetivo e sintetize a resposta encontrada em um ou dois parágrafos.',
        },
        {
          title: 'Trabalhos futuros',
          hint: 'Aponte uma ou duas extensões concretas para a pesquisa.',
        },
      ],
    },
  },
};

const CATALOG_EN: OutlineCatalog = {
  chapters: {
    introduction: {
      hint:
        'The introduction moves from the general topic to the specific problem and ends with objectives and the organisation of the work.',
      sections: [
        {
          title: 'Context',
          hint:
            'Introduce the topic and its context from the general to the specific, supported by recent references.',
        },
        {
          title: 'Research problem',
          hint:
            'State the question the work answers and explain why it remains unresolved.',
        },
        {
          title: 'Objectives',
          hint:
            'Write the general objective in one sentence and list specific, measurable objectives.',
        },
        {
          title: 'Justification',
          hint:
            'Show the academic and practical relevance of the work and what it adds to the field.',
        },
        {
          title: 'Organisation of the work',
          hint: 'Summarise in one paragraph what each chapter presents.',
        },
      ],
    },
    review: {
      hint:
        'The literature review positions the work: introduce concepts, compare studies and close with the gap.',
      sections: [
        {
          title: 'Fundamental concepts',
          hint:
            'Define the essential concepts with support from authors and fix the terminology used in the work.',
        },
        {
          title: 'Related work',
          hint:
            'Compare studies close to yours: what each one did, which methods it used and how it differs.',
        },
        {
          title: 'Synthesis and gaps',
          hint:
            'Synthesise what the literature shows and point out the gap your work fills.',
        },
      ],
    },
    method: {
      hint:
        'The method describes the path taken in enough detail for someone else to reproduce the study.',
      sections: [
        {
          title: 'Research characterisation',
          hint:
            'Classify the research (approach, nature and objective) and justify the methodological choices.',
        },
        {
          title: 'Procedures',
          hint:
            'Describe step by step how the study was conducted, including stages, period and participants.',
        },
        {
          title: 'Instruments and data',
          hint:
            'Explain collection instruments, data sources, inclusion criteria and ethical aspects.',
        },
        {
          title: 'Analysis',
          hint:
            'Explain how the data were analysed and which metrics or techniques were used.',
        },
      ],
    },
    results: {
      hint:
        'Present the results with evidence and discuss what they mean in light of the objectives and the literature.',
      sections: [
        {
          title: 'Results',
          hint:
            'Present the results with figures and tables, without interpreting them yet; highlight the main findings.',
        },
        {
          title: 'Discussion',
          hint:
            'Interpret the results in light of the literature and objectives, agreeing and contrasting with other studies.',
        },
        {
          title: 'Limitations',
          hint:
            'Acknowledge the limitations of the study and explain how they affect the interpretation.',
        },
      ],
    },
    discussion: {
      hint:
        'The discussion interprets the results, relates them to the literature and acknowledges the limits of the study.',
      sections: [
        {
          title: 'Results',
          hint: 'Restate the main findings in order of importance before interpreting them.',
        },
        {
          title: 'Discussion',
          hint:
            'Interpret the results in light of the literature and objectives, agreeing and contrasting with other studies.',
        },
        {
          title: 'Limitations',
          hint:
            'Acknowledge the limitations of the study and explain how they affect the interpretation.',
        },
      ],
    },
    conclusion: {
      hint:
        'The conclusion restates the objectives, highlights the contributions and points to future work — without new results.',
      sections: [
        {
          title: 'Objectives revisited',
          hint:
            'Revisit each objective and state, in a few lines, what was achieved.',
        },
        {
          title: 'Contributions',
          hint:
            'Highlight the theoretical and practical contributions of the work to the field.',
        },
        {
          title: 'Future work',
          hint: 'Suggest concrete, feasible directions for further research.',
        },
      ],
    },
  },
  article: {
    introduction: {
      hint:
        'In an article the introduction is short: topic, problem, objective and contribution in a few paragraphs.',
      sections: [
        {
          title: 'Context and problem',
          hint:
            'Introduce the topic and the research problem in one or two paragraphs, with essential references.',
        },
        {
          title: 'Objectives and justification',
          hint:
            'State the objective and the expected contribution; justify the relevance in a few sentences.',
        },
        {
          title: 'Organisation of the article',
          hint: 'Summarise in one paragraph the structure of the following sections.',
        },
      ],
    },
    review: {
      hint:
        'An article review is objective: only the works that support the problem and the gap.',
      sections: [
        {
          title: 'Related work',
          hint:
            'Compare the closest studies and highlight differences in method and results.',
        },
        {
          title: 'Synthesis and gaps',
          hint:
            'In one paragraph, synthesise what is known and the gap the article addresses.',
        },
      ],
    },
    method: {
      hint:
        'The method must allow reproduction: materials, procedures and analysis in sequence.',
      sections: [
        {
          title: 'Procedures',
          hint:
            'Describe the study design and the stages carried out, with period and participants.',
        },
        {
          title: 'Data and analysis',
          hint:
            'Explain the data sources, instruments and analysis techniques used.',
        },
      ],
    },
    results: {
      hint:
        'Present the evidence and discuss its meaning directly, without repeating the methodology.',
      sections: [
        {
          title: 'Results',
          hint:
            'Show the essential tables and figures and highlight the findings that answer the objective.',
        },
        {
          title: 'Discussion',
          hint:
            'Relate the findings to the literature, pointing out agreements, divergences and implications.',
        },
      ],
    },
    discussion: {
      hint:
        'The discussion interprets the findings and compares them with the literature directly.',
      sections: [
        {
          title: 'Results',
          hint: 'Restate the main findings before interpreting them.',
        },
        {
          title: 'Discussion',
          hint:
            'Relate the findings to the literature, pointing out agreements, divergences and implications.',
        },
      ],
    },
    conclusion: {
      hint:
        'An article conclusion is brief: objective achieved, contribution and future work.',
      sections: [
        {
          title: 'Conclusions',
          hint:
            'Revisit the objective and summarise the answer found in one or two paragraphs.',
        },
        {
          title: 'Future work',
          hint: 'Point out one or two concrete extensions for the research.',
        },
      ],
    },
  },
};

/** Remove acentos, pontuação e numeração para reconhecer o capítulo pelo título. */
export function normalizeChapterTitle(title: string): string {
  return title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Reconhece o tipo do capítulo pelo título, em português ou em inglês.
 * Aceita variações como "1. Introdução", "Capítulo 2 – Metodologia" e "Results and Discussion".
 */
export function recognizeChapterTitle(title: string): OutlineChapter | null {
  const normalized = normalizeChapterTitle(title);
  if (!normalized) return null;

  if (/\b(results and discussion|resultados e discussao)\b/.test(normalized)) return 'results';
  if (/\b(introduction|introducao|consideracoes iniciais)\b/.test(normalized)) return 'introduction';
  if (
    /\b(literature review|related work|theoretical background|background|revisao da literatura|revisao de literatura|revisao bibliografica|fundamentacao|fundamentacao teorica|referencial teorico|embasamento teorico)\b/.test(
      normalized,
    )
  ) {
    return 'review';
  }
  if (/\b(methodology|method|methods|metodologia|procedimentos metodologicos)\b/.test(normalized)) {
    return 'method';
  }
  if (/\b(discussion|discussao)\b/.test(normalized)) return 'discussion';
  if (/\b(results|resultados)\b/.test(normalized)) return 'results';
  if (/\b(conclusion|conclusions|conclusao|conclusoes|consideracoes finais)\b/.test(normalized)) {
    return 'conclusion';
  }
  return null;
}

/** Especificação (sem a árvore TipTap) do esqueleto sugerido para o capítulo. */
export function chapterOutlineSpec(
  template: TemplateId,
  title: string,
  language: DocumentLanguage = 'pt-BR',
): OutlineSpec | null {
  const chapter = recognizeChapterTitle(title);
  if (!chapter) return null;
  const catalog = language === 'en' ? CATALOG_EN : CATALOG_PT;
  const source = template === 'artigo' ? catalog.article : catalog.chapters;
  return source[chapter];
}

function hintNode(text: string): DocNode {
  return { type: 'hint', attrs: { text } };
}

function headingNode(level: number, text: string): DocNode {
  return { type: 'heading', attrs: { level }, content: [{ type: 'text', text }] };
}

function paragraphNode(): DocNode {
  return { type: 'paragraph' };
}

/**
 * Conteúdo inicial de um capítulo criado a partir de um modelo: título, seções
 * sugeridas (heading 2) e nós `hint` com orientações de escrita.
 *
 * - `dissertacao`, `tcc` e `tese` usam a estrutura completa;
 * - `artigo` usa uma versão mais enxuta;
 * - títulos não reconhecidos recebem apenas o título e um parágrafo vazio.
 */
export function chapterOutline(
  template: TemplateId,
  title: string,
  language: DocumentLanguage = 'pt-BR',
): ChapterContent {
  const spec = chapterOutlineSpec(template, title, language);
  const content: DocNode[] = [headingNode(1, title)];

  if (!spec) {
    content.push(paragraphNode());
    return { type: 'doc', content };
  }

  content.push(hintNode(spec.hint));
  for (const section of spec.sections) {
    content.push(headingNode(2, section.title), hintNode(section.hint), paragraphNode());
  }

  return { type: 'doc', content };
}
