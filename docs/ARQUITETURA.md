# Acadoc — Arquitetura

Editor web de documentos acadêmicos. O usuário escreve em um editor visual (sem
Markdown ou LaTeX aparentes); o PDF final é produzido por Pandoc + LaTeX
(abnTeX2) de forma totalmente automática.

## Visão geral

```
apps/web        Frontend (React 19 + Vite + TipTap 3 + MathLive + KaTeX)
apps/server     API HTTP (Fastify 5 + node:sqlite) e compilação de PDF
packages/shared Tipos, contrato da API e conversores puros (sem I/O)
templates/      Template LaTeX do Pandoc e estilos CSL de citação
e2e/            Testes end-to-end (Playwright)
```

Fluxo de dados:

```
Editor (JSON TipTap) ──PATCH──▶ API ──▶ SQLite (capítulos, bibliografia, configurações)
                                   └──▶ DATA_DIR/projects/<id>/images (arquivos)
"Gerar PDF" ──POST /compile──▶ Compilador:
   1. JSON de cada capítulo incluído ──docToMarkdown──▶ Markdown (dialeto Pandoc)
   2. Bibliografia ──toBibtex──▶ refs.bib
   3. Configurações ──buildMetadata──▶ metadata.yaml
   4. pandoc --template academic.latex --citeproc --csl <estilo> --pdf-engine <motor>
   5. PDF salvo em DATA_DIR/projects/<id>/builds/<jobId>.pdf
```

## packages/shared

Código puro, testável sem servidor ou navegador.

| Arquivo | Responsabilidade |
|---|---|
| `types.ts` | Modelo de dados (usuários, projetos, capítulos, imagens, bibliografia, configurações) |
| `api.ts` | Contrato de rotas HTTP e corpos de requisição/resposta |
| `defaults.ts` | Configurações padrão e capítulos iniciais por modelo |
| `markdown/docToMarkdown.ts` | JSON TipTap → Markdown Pandoc |
| `bibtex/parse.ts`, `bibtex/serialize.ts` | Importação e exportação BibTeX |
| `bibtex/format.ts` | Rótulo curto de citação para o editor, ex. "Vaswani et al. (2017)" |
| `labels.ts` | Normalização e validação de labels (`fig-`, `tab-`, `eq-`) |

### Conversão para Markdown (regras)

| Nó | Saída Pandoc |
|---|---|
| `heading` nível 1 | `# Título` (capítulo); níveis 2–4 → `##`…`####` |
| marcas | `**negrito**`, `*itálico*`, `[sublinhado]{.underline}`, `~~tachado~~`, `^sup^`, `~sub~`, `[texto](url)`; realce → `[texto]{.mark}` |
| `figure` | `![Legenda](images/<arquivo>){#fig-label width=80%}` em parágrafo próprio |
| `mathInline` | `$latex$` |
| `mathBlock` com label | bloco LaTeX bruto: `` ```{=latex} `` com `\begin{equation}\label{eq-label} … \end{equation}` |
| `mathBlock` sem label | `$$latex$$` |
| `citation` parentética | `[@k1; @k2, p. 10]` |
| `citation` narrativa | `@k1` |
| `crossRef` | `` `\ref{label}`{=latex} `` precedido do nome do tipo ("Figura", "Tabela", "Equação") |
| `table` | pipe table + `: Legenda {#tab-label}` |
| texto comum | escapar caracteres especiais do Markdown (`*`, `_`, `` ` ``, `#` no início, `[`, `]`, `$`, `@`, `\`, `<`) |

Labels usam o prefixo do tipo e apenas `[a-z0-9-]` (ex.: `fig-arquitetura`).

## apps/server

| Módulo | Responsabilidade |
|---|---|
| `config.ts` | Variáveis de ambiente (`PORT`, `DATA_DIR`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `PDF_ENGINE`, `PANDOC_BIN`, `TECTONIC_BIN`) |
| `db/` | Conexão `node:sqlite`, migrações versionadas, repositórios por entidade |
| `auth/` | Hash de senha (`crypto.scrypt`), sessões no banco, cookie httpOnly `acadoc_session`, guarda `requireUser`/`requireAdmin` |
| `routes/` | Uma rota por recurso: `auth`, `users`, `projects`, `chapters`, `images`, `bib`, `compile` |
| `storage/` | Arquivos de imagem e PDFs em `DATA_DIR` |
| `compiler/` | Monta o diretório de build, chama o Pandoc, traduz erros do LaTeX em mensagens amigáveis; fila com 1 compilação simultânea por projeto |
| `app.ts` | `buildApp(config)` monta o Fastify (usado pelos testes com `app.inject`) |
| `main.ts` | Inicializa banco, cria o admin inicial e sobe o servidor; em produção serve `apps/web/dist` |

### Usuários

- Não existe auto-registro.
- Na primeira inicialização, se não houver nenhum usuário, cria o admin a partir de
  `ADMIN_USERNAME`/`ADMIN_PASSWORD`.
- Apenas administradores criam, editam e removem usuários (`/admin/usuarios` no frontend).
- Cada usuário acessa somente os próprios projetos; o acesso a projeto de outro usuário retorna 404.

### Compilação

- Template único `templates/academic.latex` com classe `abntex2` para `tcc`, `dissertacao` e `tese`,
  e `article` (com `abntex2` em modo `article`) para `artigo`. As variáveis do Pandoc vêm das
  configurações: capa, folha de rosto, resumo, sumário, listas, referências.
- Artigos com leiaute próprio usam `templates/artigo-sbc.latex` ou `templates/artigo-ieee.latex`.
- Os templates são independentes do motor: `\usepackage{iftex}` escolhe o preâmbulo do
  pdflatex (`fontenc` T1, `inputenc` UTF-8, `lmodern`, `textcomp`) ou das fontes OpenType
  (`fontspec`/`unicode-math`) para XeLaTeX e LuaTeX. Mesmo esquema do template do Pandoc.
- No pdflatex, caracteres Unicode comuns em texto acadêmico são mapeados com
  `\DeclareUnicodeCharacter`: aspas curvas, travessões, reticências, ≤ ≥ ≠ ± × ° µ → ← ∞,
  letras gregas e afins. Um caractere sem representação vira uma mensagem amigável, nunca o
  erro cru do LaTeX.
- Motor: `pdflatex` na imagem Docker (TeX Live do apt), também o padrão em produção quando
  `PDF_ENGINE` não é definido; `tectonic` no desenvolvimento local; `xelatex` continua aceito
  e usa o mesmo TeX Live.
- Citações via `--citeproc` com o CSL do estilo escolhido (`templates/csl`).
- Erros do LaTeX nunca são exibidos crus ao usuário; o log fica salvo no build.

## apps/web

| Pasta | Responsabilidade |
|---|---|
| `src/api/` | Cliente HTTP tipado (a partir de `@acadoc/shared`) e hooks React Query |
| `src/app/` | Rotas (`/login`, `/`, `/projeto/:id`, `/admin/usuarios`), layout, guarda de autenticação |
| `src/editor/` | TipTap: extensões personalizadas (`figure`, `mathBlock`, `mathInline`, `citation`, `crossRef`, tabela com legenda), barra de ferramentas, salvamento automático |
| `src/sidebar/` | Painéis Documentos, Imagens, Bibliografia |
| `src/dialogs/` | Equação (MathLive + pré-visualização KaTeX), Figura, Citação, Referência cruzada, Importar BibTeX, Configurações do documento, Gerar PDF |
| `src/ui/` | Componentes reutilizáveis (Button, IconButton, Dialog, Popover, Select, Toggle, TextField, Menu) |
| `src/styles/` | Tokens de design e estilos globais |

### Diretrizes de interface

- Referência visual: `docs/referencia-ui.png`. Estilo minimalista, fundo claro, cor de
  destaque roxa (`#5b4bdb`), cantos arredondados, ícones de traço fino (lucide).
- Cabeçalho: logotipo "Acadoc", indicador "Salvo"/"Salvando…", botão "Configurações do documento"
  e botão principal "Gerar PDF".
- Barra lateral esquerda com três seções (Documentos, Imagens, Bibliografia), cada uma com botão `+`
  e menu `⋯` por item.
- Área central com barra de ferramentas (estilo de parágrafo, formatação, listas, alinhamento,
  imagem, equação, citação, link, referência cruzada) e o texto do capítulo.
- Equações, figuras, citações e referências aparecem renderizadas; ao clicar, ficam editáveis.
- Nada de Markdown, comandos LaTeX ou opções técnicas fora de "Configurações do documento".

## Testes

| Nível | Ferramenta | Onde |
|---|---|---|
| Unitário | Vitest | `packages/shared/src/**/*.test.ts`, `apps/server/test`, `apps/web/test` |
| Integração | Vitest + `app.inject` | `apps/server/test` (API + banco em diretório temporário + compilação real) |
| End-to-end | Playwright (Chromium) | `e2e/` |

Fluxos críticos cobertos pelo E2E: login e gestão de usuários; criação de projeto; edição e
persistência de capítulos; inserção de imagem com legenda; referência cruzada; importação BibTeX e
citação; edição de equação; configuração de modelo; geração e download do PDF.

## Implantação

`Dockerfile` multi-estágio (build do frontend + runtime com Node 24, Pandoc e TeX Live com abnTeX2)
e `docker-compose.yml` com volume persistente para `DATA_DIR`.

A imagem gera os PDFs com `pdflatex` (`PDF_ENGINE`), usando o TeX Live do apt. Além dos pacotes
de LaTeX das classes e templates (`texlive-publishers`, `texlive-latex-extra`), a imagem inclui
`texlive-plain-generic`, que fornece o `soul` (`\hl`, `\ul`, `\st` do Pandoc). Ainda no build, a
etapa `docker/smoke` compila documentos de exemplo (dissertação ABNT, artigo SBC, artigo IEEE e
documento em inglês) com os mesmos templates e o `pdflatex` da imagem; o build falha se algum
PDF não for gerado, e os artefatos são apagados em seguida.
