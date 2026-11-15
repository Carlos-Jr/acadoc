# Revisão de UX/UI — rodada 1

Telas avaliadas em 1440×900 e 390×844 contra `docs/referencia-ui.png`, com dados reais
(projeto TCC, figura, equação numerada, citações, referência cruzada) e PDF gerado de ponta a ponta.

**Pontos fortes:** fidelidade alta à referência no editor (cartão central, chips de citação,
figura com label e legenda, equação centralizada), login limpo e sem cadastro, diálogos de
citação, BibTeX, elementos e usuários claros; PDF ABNT completo (capa, folha de rosto,
sumário, listas, figura, equação, referências).

## Interface (apps/web)

| # | Sev. | Tela | Problema | Correção esperada |
|---|---|---|---|---|
| U1 | Alta | Configurações | Na aba "Informações acadêmicas" as abas rolam junto com o conteúdo e somem; o usuário perde a navegação. Esc com o foco em um campo não fecha o diálogo. | Cabeçalho, abas e rodapé fixos; só o corpo rola. Esc fecha em qualquer foco. |
| U2 | Alta | Configurações › Arquivos | O título do capítulo aparece duplicado (à esquerda e à direita). | Mostrar uma vez; à direita apenas o toggle "Incluir no PDF". |
| U3 | Alta | Editor em telas estreitas | Abaixo de ~900 px o cabeçalho empilha e o editor fica fora da tela, abaixo da barra lateral. | Barra lateral vira gaveta (botão de menu); cabeçalho compacto (ícones com aria-label); editor ocupa a largura toda; barra de ferramentas rola na horizontal. |
| U4 | Alta | Editor ↔ PDF | A numeração diverge: no editor aparece "Equação (1)", no PDF "Equação 1.1" e "(1.1)". A numeração do editor reinicia por capítulo. | Numeração global e contínua de figuras, tabelas e equações, seguindo a ordem dos capítulos incluídos, igual ao PDF (veja P4). |
| U5 | Alta | Citações | O editor mostra "(Vaswani et al., 2017)" e o PDF em ABNT mostra "(Vaswani; Shazeer; Parmar, 2017)". | O rótulo do chip segue o estilo escolhido: ABNT lista até 3 autores separados por ";" e usa et al. a partir de 4; APA usa et al. a partir de 3; IEEE usa "[n]" pela ordem da primeira citação. |
| U6 | Alta | Referência cruzada | Só lista alvos do capítulo atual; alvos de outros capítulos aparecem como "referência quebrada". | Resolver e listar labels de todos os capítulos do projeto. |
| U7 | Média | Equação | O placeholder do MathLive aparece como "Digiteaequação" (sem espaços). A paleta quebra em duas linhas, com "αβ" sozinho. | Placeholder com `\text{Digite a equação}` ou rótulo sobreposto; paleta em uma linha (letras gregas e extras em um menu "Mais"). |
| U8 | Média | Menu de referência cruzada | Os itens têm ✓ e parecem seleções; não há contexto. | Ícone do tipo (imagem, Σ, tabela), número e trecho da legenda ("Figura 1 — Arquitetura geral…"), agrupados por tipo. |
| U9 | Média | Barra lateral | Nomes de capítulos truncados ("Fundamentação te…") e miniaturas de imagem muito pequenas. | Barra lateral um pouco mais larga, tooltip com o nome completo, miniaturas de ~56×40 com object-fit cover. |
| U10 | Média | Bibliografia | Três botões de ícone no cabeçalho (importar, exportar, adicionar), inconsistentes com as outras seções. | Um único "+" que abre o menu Adicionar manualmente / Importar BibTeX / Exportar .bib. |
| U11 | Média | Projetos | O chip do modelo, longo e em caixa alta, quebra em duas linhas; só o botão "Abrir" abre o projeto. | Nome curto ("TCC", "Artigo", "Dissertação", "Tese"); cartão inteiro clicável; data relativa ("editado há 5 min"). |
| U12 | Média | Citação | "Inserir citação" fica habilitado sem nenhuma referência selecionada; a pré-visualização vazia parece um chip. | Desabilitar sem seleção; estado vazio em texto cinza. |
| U13 | Média | Gerar PDF | A capa e a folha de rosto saem sem autor e instituição sem nenhum aviso. | Antes de compilar, aviso não bloqueante listando campos faltantes, com "Preencher agora" abrindo Configurações na aba certa. |
| U14 | Baixa | Gerar PDF | O visualizador depende do leitor de PDF do navegador. | Botão "Abrir em nova aba" além de "Baixar PDF". |

## PDF (compilador e template)

| # | Sev. | Problema | Correção esperada |
|---|---|---|---|
| P1 | Alta | Referência `@inproceedings` sai como "In: 2017." e perde o `booktitle`. | Mapear corretamente para o CSL (container-title); testar article, book, inbook, incollection, inproceedings, thesis, techreport, online. |
| P2 | Alta | O sumário lista a si mesmo ("Sumário … 1"), além de "Lista de ilustrações" e "Lista de tabelas". | Elementos pré-textuais não constam no sumário (ABNT NBR 6027). |
| P3 | Média | A lista de tabelas sai como página vazia quando não há tabelas (o mesmo vale para figuras). | Omitir a lista automaticamente quando não houver itens. |
| P4 | Alta | Numeração por capítulo (1.1) diverge do editor. | Numeração contínua (`\counterwithout`) de figuras, tabelas e equações; referência a equação no texto como "Equação (1)". |
| P5 | Baixa | "Lista de ilustrações" não bate com o nome do toggle "Lista de figuras". | Título "Lista de figuras". |
