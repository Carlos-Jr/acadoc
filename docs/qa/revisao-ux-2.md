# Revisão de UX/UI — rodada 2

Avaliação feita sobre as telas reais durante os testes end-to-end (1440×900), depois das novas funcionalidades.

**Pontos fortes:** estrutura guiada com dicas discretas e dispensáveis; menu "/" flutuante com descrições; chips de citação e referência legíveis; Assistente com diferenças claras e explicação; linha do tempo do histórico com resumo legível; modo foco limpo; modo revisão para o orientador.

| # | Sev. | Onde | Problema | Correção esperada |
|---|---|---|---|---|
| R1 | Alta | Cabeçalho | Cinco botões só com ícone (Histórico, Compartilhar, Verificar, Configurações, Exportar). O botão com texto "Configurações do documento" da referência virou uma engrenagem, e a descoberta das funções ficou ruim. Há dois indicadores de estado ("Salvo" + "Ponto salvo agora mesmo"). | Seguir a referência: "Configurações do documento" com texto; "Verificar" com texto; Histórico, Compartilhar e Exportar agrupados em um botão "Mais" (⋯) com rótulos, ou botões com texto se couber. Um único indicador: "Salvo · ponto há 2 min" (clicar abre o histórico). |
| R2 | Alta | Barra de ferramentas | Em 1440 px com o painel aberto, quebra em duas linhas (busca e atalhos descem). | Uma linha só: itens menos usados (localizar, atalhos, pendente, tabela) em um menu "Mais" (⋯) à direita, que recolhe conforme a largura disponível. |
| R3 | Média | Barra de ferramentas | "Marcar como pendente" usa ⚠ (triângulo de alerta), que sugere erro. | Ícone lucide `Flag` ou `BookmarkPlus`. |
| R4 | Média | Trilho lateral | Selos numéricos em quase todos os ícones (5, 1, 1, 3, 1) viram ruído. | Selo só no que exige atenção: comentários abertos e problemas da verificação; contagens dentro do painel. |
| R5 | Média | Editor | Ao focar o texto aparece uma moldura roxa grossa em volta da área inteira (E5). | Sem moldura no conteúdo editável; o foco é indicado pelo cursor. |
| R6 | Média | Figura | O campo de legenda é estreito e corta o placeholder ("Adicione uma l…"). | Legenda ocupando a largura da figura, com quebra de linha automática (textarea autoajustável). |
| R7 | Média | Assistente (legenda) | Ver E8. | — |
| R8 | Baixa | Menu "/" | Descrições com capitalização inconsistente ("fórmula numerada…", "cita uma seção…", "observação…"). | Todas com inicial maiúscula. |
| R9 | Baixa | Estrutura guiada | Parágrafos vazios entre dica e próximo título criam grandes vãos. | Um único parágrafo vazio por seção, com placeholder "Escreva aqui…" visível só nele. |
| R10 | Baixa | Ícones | Ilustração do estado vazio de projetos desenhada à mão em SVG. | Composição com ícones do lucide-react. |
