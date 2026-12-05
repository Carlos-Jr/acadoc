import type { DocumentLanguage } from '@editmytex/shared';

/**
 * Banco curado de frases acadêmicas, agrupadas pela função que exercem no texto.
 * Os rótulos das categorias ficam em português (idioma da interface); as frases
 * seguem o idioma do documento. O marcador `[...]` indica uma lacuna a preencher.
 */

export type PhraseCategoryId =
  | 'introduce-topic'
  | 'objective'
  | 'justify'
  | 'cite'
  | 'compare'
  | 'contrast'
  | 'add'
  | 'exemplify'
  | 'method'
  | 'results'
  | 'discuss'
  | 'limitations'
  | 'conclude'
  | 'transitions';

export interface PhraseCategory {
  id: PhraseCategoryId;
  label: string;
  phrases: string[];
}

const LABELS: Record<PhraseCategoryId, string> = {
  'introduce-topic': 'Introduzir o tema',
  objective: 'Apresentar objetivo',
  justify: 'Justificar',
  cite: 'Citar autores',
  compare: 'Comparar',
  contrast: 'Contrastar',
  add: 'Adicionar',
  exemplify: 'Exemplificar',
  method: 'Descrever metodologia',
  results: 'Apresentar resultados',
  discuss: 'Discutir',
  limitations: 'Reconhecer limitações',
  conclude: 'Concluir',
  transitions: 'Transições',
};

function group(id: PhraseCategoryId, phrases: string[]): PhraseCategory {
  return { id, label: LABELS[id], phrases };
}

const PHRASES_PT: PhraseCategory[] = [
  group('introduce-topic', [
    'Nos últimos anos, o tema de [...] tem recebido atenção crescente da comunidade científica.',
    'A crescente disponibilidade de [...] tem transformado a forma como [...]',
    'O avanço de [...] trouxe novas oportunidades e desafios para [...]',
    'Este trabalho insere-se no campo de [...], que investiga [...]',
    'Nas últimas décadas, pesquisadores têm se dedicado a compreender [...]',
    'A literatura recente aponta um interesse crescente por [...]',
    'O cenário atual de [...] é marcado por [...]',
    'Com o crescimento de [...], tornou-se necessário compreender [...]',
    'A discussão sobre [...] ganhou destaque em função de [...]',
    'Este artigo aborda [...] a partir da perspectiva de [...]',
  ]),
  group('objective', [
    'O objetivo geral deste trabalho é [...]',
    'Este estudo tem como objetivo investigar [...]',
    'O presente trabalho busca analisar [...]',
    'Pretende-se, com esta pesquisa, compreender [...]',
    'Este artigo propõe uma abordagem para [...]',
    'Os objetivos específicos são: [...]',
    'A pesquisa visa responder à seguinte pergunta: [...]',
    'Delimita-se como objetivo principal [...]',
    'Este estudo se propõe a avaliar [...]',
    'O propósito desta investigação é examinar [...]',
  ]),
  group('justify', [
    'A relevância deste estudo justifica-se pela [...]',
    'Esta pesquisa é relevante porque [...]',
    'Tal investigação mostra-se necessária diante de [...]',
    'O interesse pelo tema decorre de [...]',
    'Justifica-se a escolha do tema em razão de [...]',
    'Do ponto de vista prático, este trabalho contribui para [...]',
    'Do ponto de vista teórico, espera-se contribuir para [...]',
    'A lacuna identificada na literatura motiva [...]',
    'Este estudo atende à demanda por [...]',
  ]),
  group('cite', [
    'Segundo Silva (2024), [...]',
    'De acordo com Silva e Souza (2023), [...]',
    'Silva et al. (2022) argumentam que [...]',
    'Como apontam Silva et al. (2021), [...]',
    'Para Silva (2020), [...]',
    'Na perspectiva de Silva e Souza (2019), [...]',
    'Diversos autores (SILVA, 2024; SOUZA, 2023) defendem que [...]',
    'A literatura especializada (SILVA, 2022) indica que [...]',
    'Conforme discutido por Silva (2021), [...]',
  ]),
  group('compare', [
    'De modo semelhante, Silva (2024) observou que [...]',
    'Alinhado a esse entendimento, Souza (2023) destaca [...]',
    'Assim como Silva et al. (2022), este estudo identifica [...]',
    'Os resultados corroboram os achados de Silva (2021).',
    'Essa constatação converge com a de Souza (2020).',
    'Ambos os trabalhos compartilham a premissa de que [...]',
    'Tanto Silva (2024) quanto Souza (2023) apontam [...]',
    'Em consonância com a literatura, verifica-se [...]',
    'A análise confirma a tendência descrita por Silva (2022).',
  ]),
  group('contrast', [
    'Em contrapartida, Silva (2024) defende que [...]',
    'Diferentemente de Souza (2023), este estudo considera [...]',
    'Ao contrário do que propõe Silva (2022), [...]',
    'No entanto, os resultados divergem de [...]',
    'Ainda que Silva (2021) tenha observado [...], este trabalho encontrou [...]',
    'Essa abordagem difere da adotada por Souza (2020) em [...]',
    'Se, por um lado, Silva (2024) destaca [...], por outro, Souza (2023) ressalta [...]',
    'Entretanto, essa interpretação não é consensual.',
    'Os achados não confirmam a hipótese de Silva (2022).',
  ]),
  group('add', [
    'Além disso, [...]',
    'Somado a isso, [...]',
    'Outro aspecto relevante é [...]',
    'Acrescenta-se que [...]',
    'Não apenas [...] como também [...]',
    'A isso se soma [...]',
    'Paralelamente, verifica-se [...]',
    'Cabe destacar ainda que [...]',
    'A esse respeito, cumpre observar que [...]',
  ]),
  group('exemplify', [
    'Por exemplo, [...]',
    'A título de ilustração, [...]',
    'Como exemplo, pode-se citar [...]',
    'Tal situação pode ser observada em [...]',
    'Isso fica evidente no caso de [...]',
    'Um caso representativo é [...]',
    'Considere-se, por exemplo, [...]',
    'Entre os casos analisados, destaca-se [...]',
    'A prática de [...] ilustra esse cenário.',
  ]),
  group('method', [
    'A pesquisa adota uma abordagem qualitativa, de caráter exploratório.',
    'Trata-se de uma pesquisa quantitativa, descritiva e de campo.',
    'O estudo foi conduzido em três etapas: [...]',
    'Os dados foram coletados por meio de [...]',
    'A amostra foi composta por [...] participantes, selecionados por [...]',
    'A coleta ocorreu entre [...] e [...].',
    'Os instrumentos utilizados foram [...]',
    'Os dados foram analisados com base em [...]',
    'Foram adotados os seguintes critérios de inclusão: [...]',
    'A análise seguiu as etapas propostas por [...]',
  ]),
  group('results', [
    'Os resultados indicam que [...]',
    'A análise dos dados revelou que [...]',
    'Observou-se um aumento de [...]% em [...]',
    'A Tabela [...] apresenta os resultados de [...]',
    'A Figura [...] ilustra o comportamento de [...]',
    'Os dados mostram uma tendência de [...]',
    'Verificou-se que [...]',
    'Entre os resultados obtidos, destaca-se [...]',
    'Os valores encontrados variam entre [...] e [...].',
  ]),
  group('discuss', [
    'Esse resultado pode ser explicado por [...]',
    'Tal achado está alinhado com o objetivo de [...]',
    'Os resultados sugerem que [...]',
    'Esse comportamento indica que [...]',
    'Uma possível interpretação para esse resultado é [...]',
    'Os achados reforçam a importância de [...]',
    'Isso implica que [...]',
    'Do ponto de vista teórico, esse resultado contribui para [...]',
    'Esses resultados têm implicações práticas para [...]',
  ]),
  group('limitations', [
    'Uma limitação deste estudo é [...]',
    'A pesquisa não contemplou [...]',
    'O tamanho da amostra limita a generalização dos resultados.',
    'A coleta de dados restringiu-se a [...]',
    'Os resultados devem ser interpretados com cautela devido a [...]',
    'Não foi possível avaliar [...]',
    'Essa limitação não invalida os achados, mas indica a necessidade de [...]',
    'Estudos futuros poderão superar essa limitação por meio de [...]',
    'O escopo deste trabalho não inclui [...].',
  ]),
  group('conclude', [
    'Conclui-se que [...]',
    'Os resultados permitem concluir que [...]',
    'Este trabalho demonstrou que [...]',
    'Em síntese, a pesquisa alcançou o objetivo de [...]',
    'A contribuição principal deste estudo é [...]',
    'O método proposto mostrou-se adequado para [...]',
    'Como trabalhos futuros, sugere-se [...]',
    'Recomenda-se a ampliação de [...] em estudos posteriores.',
    'Espera-se que este trabalho contribua para [...]',
  ]),
  group('transitions', [
    'Neste capítulo, são apresentados [...]',
    'Na próxima seção, discute-se [...]',
    'Inicialmente, apresenta-se [...]',
    'Em seguida, descreve-se [...]',
    'Por fim, são discutidas [...]',
    'Antes de prosseguir, é importante definir [...]',
    'Retomando o problema apresentado, [...]',
    'Diante do exposto, [...]',
    'De modo geral, [...]',
    'Em suma, [...]',
  ]),
];

const PHRASES_EN: PhraseCategory[] = [
  group('introduce-topic', [
    'In recent years, the topic of [...] has received growing attention from the research community.',
    'The increasing availability of [...] has transformed the way [...]',
    'Advances in [...] have brought new opportunities and challenges for [...]',
    'This work is situated in the field of [...], which investigates [...]',
    'Over the past decades, researchers have sought to understand [...]',
    'Recent literature shows a growing interest in [...]',
    'The current landscape of [...] is marked by [...]',
    'With the growth of [...], it has become necessary to understand [...]',
    'The debate on [...] has gained prominence because of [...]',
    'This article addresses [...] from the perspective of [...]',
  ]),
  group('objective', [
    'The main objective of this work is to [...]',
    'This study aims to investigate [...]',
    'The present work seeks to analyse [...]',
    'This research intends to understand [...]',
    'This article proposes an approach to [...]',
    'The specific objectives are: [...]',
    'The research seeks to answer the following question: [...]',
    'The primary objective is defined as [...]',
    'This study sets out to evaluate [...]',
    'The purpose of this investigation is to examine [...]',
  ]),
  group('justify', [
    'The relevance of this study is justified by [...]',
    'This research is relevant because [...]',
    'Such an investigation is necessary in light of [...]',
    'The interest in this topic stems from [...]',
    'The choice of topic is justified by [...]',
    'From a practical standpoint, this work contributes to [...]',
    'From a theoretical standpoint, it is expected to contribute to [...]',
    'The gap identified in the literature motivates [...]',
    'This study responds to the demand for [...]',
  ]),
  group('cite', [
    'According to Silva (2024), [...]',
    'As stated by Silva and Souza (2023), [...]',
    'Silva et al. (2022) argue that [...]',
    'As pointed out by Silva et al. (2021), [...]',
    'For Silva (2020), [...]',
    'From the perspective of Silva and Souza (2019), [...]',
    'Several authors (SILVA, 2024; SOUZA, 2023) argue that [...]',
    'The specialised literature (SILVA, 2022) indicates that [...]',
    'As discussed by Silva (2021), [...]',
  ]),
  group('compare', [
    'Similarly, Silva (2024) observed that [...]',
    'In line with this understanding, Souza (2023) highlights [...]',
    'As in Silva et al. (2022), this study identifies [...]',
    'The results corroborate the findings of Silva (2021).',
    'This finding converges with that of Souza (2020).',
    'Both works share the premise that [...]',
    'Both Silva (2024) and Souza (2023) point out [...]',
    'Consistent with the literature, [...]',
    'The analysis confirms the trend described by Silva (2022).',
  ]),
  group('contrast', [
    'In contrast, Silva (2024) argues that [...]',
    'Unlike Souza (2023), this study considers [...]',
    'Contrary to what Silva (2022) proposes, [...]',
    'However, the results differ from [...]',
    'Although Silva (2021) observed [...], this work found [...]',
    'This approach differs from that adopted by Souza (2020) in [...]',
    'While Silva (2024) highlights [...], Souza (2023) emphasises [...]',
    'Nevertheless, this interpretation is not consensual.',
    'The findings do not confirm the hypothesis of Silva (2022).',
  ]),
  group('add', [
    'Moreover, [...]',
    'In addition, [...]',
    'Another relevant aspect is [...]',
    'It should also be noted that [...]',
    'Not only [...] but also [...]',
    'To this is added [...]',
    'In parallel, [...]',
    'It is also worth highlighting that [...]',
    'In this regard, it is worth observing that [...]',
  ]),
  group('exemplify', [
    'For example, [...]',
    'As an illustration, [...]',
    'A useful example is [...]',
    'This situation can be observed in [...]',
    'This is evident in the case of [...]',
    'A representative case is [...]',
    'Consider, for instance, [...]',
    'Among the analysed cases, [...] stands out.',
    'The practice of [...] illustrates this scenario.',
  ]),
  group('method', [
    'The research adopts a qualitative, exploratory approach.',
    'This is a quantitative, descriptive field study.',
    'The study was conducted in three stages: [...]',
    'Data were collected through [...]',
    'The sample consisted of [...] participants, selected by [...]',
    'Data collection took place between [...] and [...].',
    'The instruments used were [...]',
    'The data were analysed based on [...]',
    'The following inclusion criteria were adopted: [...]',
    'The analysis followed the stages proposed by [...]',
  ]),
  group('results', [
    'The results indicate that [...]',
    'The data analysis revealed that [...]',
    'An increase of [...]% was observed in [...]',
    'Table [...] presents the results of [...]',
    'Figure [...] illustrates the behaviour of [...]',
    'The data show a trend towards [...]',
    'It was found that [...]',
    'Among the results obtained, [...] stands out.',
    'The values found range from [...] to [...].',
  ]),
  group('discuss', [
    'This result can be explained by [...]',
    'This finding is aligned with the objective of [...]',
    'The results suggest that [...]',
    'This behaviour indicates that [...]',
    'A possible interpretation of this result is [...]',
    'The findings reinforce the importance of [...]',
    'This implies that [...]',
    'From a theoretical perspective, this result contributes to [...]',
    'These results have practical implications for [...]',
  ]),
  group('limitations', [
    'One limitation of this study is [...]',
    'The research did not cover [...]',
    'The sample size limits the generalisation of the results.',
    'Data collection was restricted to [...]',
    'The results should be interpreted with caution due to [...]',
    'It was not possible to evaluate [...]',
    'This limitation does not invalidate the findings but indicates the need for [...]',
    'Future studies may overcome this limitation through [...]',
    'The scope of this work does not include [...].',
  ]),
  group('conclude', [
    'It can be concluded that [...]',
    'The results allow us to conclude that [...]',
    'This work demonstrated that [...]',
    'In summary, the research achieved the objective of [...]',
    'The main contribution of this study is [...]',
    'The proposed method proved adequate for [...]',
    'As future work, we suggest [...]',
    'Further studies should expand [...]',
    'This work is expected to contribute to [...]',
  ]),
  group('transitions', [
    'This chapter presents [...]',
    'The next section discusses [...]',
    'First, [...] is presented.',
    'Next, [...] is described.',
    'Finally, [...] is discussed.',
    'Before proceeding, it is important to define [...]',
    'Returning to the problem presented earlier, [...]',
    'In light of the above, [...]',
    'Overall, [...]',
    'In short, [...]',
  ]),
];

export const PHRASEBANK: Record<DocumentLanguage, PhraseCategory[]> = {
  'pt-BR': PHRASES_PT,
  en: PHRASES_EN,
};

/** Copia do banco por idioma, para leitura segura pelos consumidores. */
export function phrasebankFor(language: DocumentLanguage = 'pt-BR'): PhraseCategory[] {
  return PHRASEBANK[language] ?? PHRASEBANK['pt-BR'];
}

/** Remove acentos e normaliza para a busca. */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/** Filtra as frases pelo termo de busca, mantendo a ordem das categorias. */
export function filterPhrasebank(
  categories: PhraseCategory[],
  query: string,
): PhraseCategory[] {
  const needle = normalizeSearch(query);
  if (!needle) return categories;
  return categories
    .map((category) => ({
      ...category,
      phrases: category.phrases.filter(
        (phrase) =>
          normalizeSearch(phrase).includes(needle) ||
          normalizeSearch(category.label).includes(needle),
      ),
    }))
    .filter((category) => category.phrases.length > 0);
}

/** Total de frases de um banco. */
export function phraseCount(categories: PhraseCategory[]): number {
  return categories.reduce((total, category) => total + category.phrases.length, 0);
}

/** Indica se a frase tem lacuna a preencher. */
export function hasGap(phrase: string): boolean {
  return phrase.includes('[...]');
}
