# Revisão de UX/UI — rodada 3

Telas avaliadas em 1440×900 e 1280×800 com um projeto "pesado": dissertação com 63 referências,
30 imagens, siglas, equação, figura, notas e referências cruzadas.

**Pontos fortes:** cabeçalho e barra de ferramentas enxutos e fiéis à referência; "+ Inserir" com
descrições claras; paleta de comandos organizada por grupos e com dicas de teclado; trilho com 5 itens;
painéis de Recursos com abas, busca, filtros e grade de miniaturas que escalam para dezenas de itens;
banco de frases; modo foco limpo; configurações organizadas por abas.

| # | Sev. | Onde | Problema | Correção esperada |
|---|---|---|---|---|
| R11 | Alta | Layout | A página inteira rola: ao descer no capítulo ou abrir um painel, o cabeçalho e a barra de ferramentas somem. | Shell com altura fixa (100vh): cabeçalho fixo; barra de ferramentas fixa no topo do cartão do editor; só o conteúdo do capítulo rola; painéis laterais com rolagem própria. |
| R12 | Média | Menu de seleção | O botão "Comentar" fica preso em posição antiga (sobre a barra de ferramentas; sobre o título no modo foco). | Esconder ao perder a seleção ou o foco e reposicionar ao rolar. O menu de seleção também oferece negrito, itálico, link e Assistente (quando ativo). |
| R13 | Média | Paleta | Buscar "figura" traz seis "Configurações: …" porque casa "con**figura**ções" no meio da palavra. | Casamento no meio da palavra com peso mínimo, só quando faltarem resultados melhores; "Ir para Figura 1" e "Inserir figura" sempre antes. |
| R14 | Média | Menu "/" | O cabeçalho do grupo "INSERIR" aparece duas vezes. | Uma vez só. |
| R15 | Média | Verificar documento | 94 sugestões de "imagem não usada" e "referência não citada" dominam a lista. | Erros e avisos primeiro; sugestões recolhidas por padrão e agregadas por tipo ("28 imagens não usadas", expansível). |
| R16 | Média | Recursos | "não citada" e "não usada" em cor de alerta em cada item viram ruído com dezenas de itens; o seletor de ordenação ("Autor") aparece cortado. | Sem rótulo para não usados; contagem discreta para usados ("citada 2×"); o filtro "Não citadas" já cobre o caso. Ordenação legível. |
| R17 | Baixa | Siglas no texto | Primeira ocorrência renderizada como "Large Language Model ( LLM )", com espaços e chip. | "Large Language Model (LLM)", sem espaços extras e com a sigla em destaque discreto. |
| R18 | Baixa | Cabeçalho | Nome do projeto cortado cedo ("Modelos de linguage…") apesar do espaço livre. | Usar a largura disponível, com o nome completo em tooltip. |
| R19 | Baixa | Rodapé do editor | "✓ Salvo" repete o indicador do cabeçalho. | Remover do rodapé. |
| R20 | Baixa | Paleta | Comandos duplicados com nomes diferentes ("Continuar escrevendo" e "Assistente"); "Modo foco" sem o atalho exibido. | Um comando por ação, com o atalho visível. |
