<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-escuro.svg">
    <img src="docs/assets/logo-claro.svg" alt="Acadoc" width="300">
  </picture>
</p>

<p align="center">
  <strong>Editor web de trabalhos acadêmicos.</strong><br>
  Você escreve num editor visual e o Acadoc gera o PDF nas normas da ABNT (ou da SBC e do IEEE),<br>
  sem precisar ver uma linha de LaTeX ou de Markdown.
</p>

<p align="center">
  <a href="#funcionalidades">Funcionalidades</a> ·
  <a href="#como-rodar">Como rodar</a> ·
  <a href="#desenvolvimento">Desenvolvimento</a> ·
  <a href="#implantação">Implantação</a> ·
  <a href="docs/ARQUITETURA.md">Arquitetura</a>
</p>

---

O Acadoc junta, num só lugar, o editor de texto, a bibliografia, as figuras, as equações e a
geração do PDF de TCCs, dissertações, teses e artigos. O texto fica em capítulos, as citações e
as referências cruzadas se atualizam sozinhas e o PDF sai pronto do **Pandoc + LaTeX
(abnTeX2)**, com capa, folha de rosto, sumário, listas e referências.

A interface segue um princípio: **tudo acessível, pouco visível**. A tela é do texto; qualquer
ação está a um `Ctrl+K` de distância (veja [`docs/UX-PRINCIPIOS.md`](docs/UX-PRINCIPIOS.md)).

## Funcionalidades

### Projetos e modelos

- Modelos de **TCC**, **dissertação**, **tese** e **artigo**. O artigo tem três leiautes:
  ABNT, **SBC** e **IEEE** (duas colunas).
- Capítulos iniciais com **estrutura guiada**: seções sugeridas e dicas de escrita que podem ser
  dispensadas e nunca vão para o PDF.
- Documento em **português ou inglês**; a interface é sempre em português.
- Capítulos, **apêndices** e **anexos**: reordenar, renomear, excluir ou deixar fora do PDF,
  além de notas e meta de palavras por capítulo.
- Lista de projetos com filtros e recentes, **duplicar projeto** e excluir.

### Editor visual

- Texto com negrito, itálico, sublinhado, tachado, sobrescrito, subscrito, realce, cor do texto,
  links, alinhamentos, listas, citação em bloco e separador.
- Títulos de seção em até quatro níveis, numerados no PDF.
- **Figuras** com legenda, rótulo e largura. Aceitam PNG, JPEG, SVG e PDF; um PDF aparece no
  editor pela prévia da primeira página.
- **Tabelas** e **quadros** com legenda, rótulo e menu próprio.
- **Equações** em destaque ou em linha, com editor visual (MathLive) e prévia em KaTeX. Toda
  equação em destaque é numerada.
- **Referências cruzadas** a figuras, tabelas, quadros, equações e seções. O seletor mostra a
  miniatura, a legenda ou a fórmula; o número se atualiza sozinho.
- **Notas de rodapé**, **siglas** (na primeira ocorrência sai "Forma longa (SIGLA)", depois só a
  sigla, sem duplicar quando o autor já escreveu a forma longa) e **blocos de código** com
  linguagem, números de linha e temas de cor.
- **Marcar como pendente**: trechos destacados para revisar depois.
- **Colar LaTeX**: seções, listas, tabelas, equações, figuras, citações, `\ref` e código viram
  elementos do editor, sem comandos aparentes.
- **Localizar e substituir**, desfazer e refazer, modo foco e atalhos de teclado.
- **Paleta de comandos** (`Ctrl+K`) com busca inteligente, menu `/` para inserir no ponto do
  cursor e ações sobre o trecho selecionado.

### Referências bibliográficas

- Citações **entre parênteses** ou **narrativas**, com página, em estilos **ABNT autor-data**,
  **ABNT numérico** e **IEEE**.
- **Importar BibTeX**, **adicionar pelo DOI** (Crossref) ou cadastrar à mão; exportar `.bib`.
- **Anexar o PDF** de uma referência e lê-lo ao lado do texto, com atalho para citá-la.
- Citação de uma chave que não está na bibliografia fica em vermelho até a referência ser
  adicionada.

### PDF e exportação

- **Gerar PDF** completo: capa (com logotipo da instituição), folha de rosto, epígrafe, resumo e
  abstract com palavras-chave, sumário, listas de figuras, tabelas e quadros, referências,
  apêndices e anexos. A paginação segue a NBR 14724.
- **PDF rápido (rascunho)**: o texto com numeração, citações e referências, sem os elementos
  pré-textuais, e muito mais rápido.
- Configurações do documento: tamanho da fonte, espaçamento, papel A4 ou Carta, rodapé
  configurável (página, título do documento e nome do capítulo), tema dos blocos de código e
  dados da capa (autores, orientador, instituição, cidade, ano).
- Exportar **Word (.docx)**, **Markdown (.md)**, **pacote das fontes (.zip)** e **referências
  (.bib)**.
- **Erros de compilação explicados**: capítulo, seção e trecho do erro, o caractere
  problemático e todas as suas ocorrências. Há também o botão **"Mostrar no texto"**, o erro do
  LaTeX, o registro completo, "Copiar erro" e "Pedir ajuda ao Assistente". O LaTeX cru nunca
  aparece como mensagem principal.

### Assistente de escrita (DeepSeek)

- Ações sobre a seleção: melhorar a clareza, tornar mais formal, simplificar, resumir, expandir,
  corrigir gramática e ortografia e traduzir (português ↔ inglês). Também continua o texto e
  sugere a legenda de uma figura a partir da imagem.
- **Chat com ferramentas**: busca e adiciona referências (Crossref/DOI), lista e cadastra siglas,
  lê capítulos, insere citações, marca siglas, verifica o documento, consulta o último erro do
  PDF e propõe alterações de texto que só entram no documento depois do seu aceite. Tudo se
  desfaz com `Ctrl+Z`.
- **Enviar junto**: você escolhe o que vai com cada mensagem: nada, o documento inteiro, um
  capítulo ou só uma seção ou subseção. Também pode incluir o último erro do PDF.
- Fórmulas sugeridas pelo Assistente (como `$\mathrm{min}^{-1}$`) entram como equação no
  editor.
- A chave da API fica criptografada no servidor e nunca vai ao navegador. O administrador define
  o modelo e o limite de pedidos por hora.

### Revisão e escrita

- **Verificar documento**: problemas de configuração, estrutura, figuras e tabelas, referências
  e referências cruzadas, além de pontuação e maiúsculas, com atalho para o ponto do texto.
- **Revisão de estilo** no editor: frases longas, palavras repetidas, coloquialismos, primeira
  pessoa, informalidades, palavras vagas e vícios de linguagem (português e inglês).
- **Banco de frases** acadêmicas por função (introduzir o tema, objetivo, justificar, citar,
  comparar, contrastar, métodos, resultados, discussão, limitações, conclusão, transições).
- **Estatísticas de escrita** com meta diária, gráfico de palavras escritas por dia, metas por capítulo e
  uma comemoração discreta ao atingir a meta.
- **Estrutura** do documento inteiro, para navegar por capítulos e seções.

### Colaboração e histórico

- **Compartilhar** o projeto com papéis de **editor** ou **revisor** (o revisor só lê e
  comenta).
- **Escrita simultânea** com presença em tempo real: avatares de quem está no projeto, marcação na
  margem do bloco em que cada pessoa está e bloqueio por capítulo, para ninguém sobrescrever o
  texto de outra pessoa.
- **Comentários** no texto, com resolver e reabrir.
- **Histórico** com pontos automáticos (pausa na escrita, troca de capítulo, antes do PDF) e
  manuais. Você vê as diferenças entre versões e restaura capítulos.
- **Salvamento automático** 3 s após parar de digitar, com indicador "Editando" e "Salvando…".

### Administração

- Sem auto-registro: o administrador cria, edita e remove usuários. Cada pessoa troca a própria
  senha.
- Configurações do Assistente (chave, modelo, URL e limite por hora).
- Versão, commit e data da última atualização em "Sobre o Acadoc". Um aviso aparece no editor
  quando há uma versão nova.

## Como rodar

### Com Docker (recomendado)

A imagem traz Node 24, Pandoc e TeX Live com abnTeX2. No build, ela compila documentos de exemplo
e falha se algum PDF não sair.

```bash
cp .env.example .env        # defina ao menos ADMIN_PASSWORD
docker compose up -d --build
```

Depois acesse `http://localhost:3000` e entre com `ADMIN_USERNAME` / `ADMIN_PASSWORD`. Os dados
(banco SQLite, imagens e PDFs) ficam no volume `acadoc-data`.

| Variável | Para quê |
|---|---|
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | Administrador criado na primeira inicialização |
| `COOKIE_SECURE` | `true` atrás de HTTPS |
| `APP_SECRET` | Segredo que criptografa a chave do Assistente; gerado sozinho se ausente |
| `BIND_ADDR`, `PORT` | Interface e porta publicadas (padrão `127.0.0.1:3000`) |
| `PDF_ENGINE` | `pdflatex` (padrão da imagem), `xelatex` ou `tectonic` |
| `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL`, `DEEPSEEK_BASE_URL` | Valores iniciais do Assistente (também configuráveis na administração) |
| `ASSISTANT_RATE_PER_HOUR` | Pedidos ao Assistente por usuário por hora |

### Sem Docker

Requisitos: Node 24+, pnpm 10, Pandoc e um motor LaTeX (TeX Live com abnTeX2 ou Tectonic).

```bash
pnpm install
cp .env.example .env
pnpm dev                    # servidor e frontend em modo de desenvolvimento
```

## Desenvolvimento

Monorepo pnpm em TypeScript:

```
apps/web         Frontend: React 19, Vite, TipTap 3, MathLive, KaTeX
apps/server      API: Fastify 5, node:sqlite, compilação com Pandoc + LaTeX, Assistente
packages/shared  Tipos, contrato da API e conversores puros (JSON do editor → Markdown, BibTeX, LaTeX colado)
templates/       Templates LaTeX (ABNT, SBC, IEEE, rascunho) e estilos CSL
docker/          Smoke test da imagem e scripts de implantação
e2e/             Testes end-to-end (Playwright)
```

```bash
pnpm typecheck              # tipos de todos os pacotes
pnpm test                   # testes unitários e de integração (Vitest)
pnpm test:e2e               # testes end-to-end (Playwright)
pnpm build                  # build de produção
```

Os detalhes do fluxo de compilação, das regras de conversão, da escrita simultânea e do Assistente
estão em [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md).

## Implantação

A produção recebe as versões por `git push`. O gancho do servidor faz backup dos dados, constrói
a imagem com a versão atual ainda no ar, troca o container e volta à versão anterior se ele não
ficar saudável.

```bash
git push producao main
```

A configuração inicial (repositório no servidor, gancho e remoto `producao`) é feita por
[`docker/deploy/instalar.sh`](docker/deploy/instalar.sh).
