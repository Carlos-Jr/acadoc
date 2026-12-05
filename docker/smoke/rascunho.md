# Introdução

Texto de verificação do PDF rápido (rascunho), escrito direto no Markdown do
editor, com citação [@vaswani2017] e referências cruzadas para a
Figura `\ref{fig-rascunho}`{=latex}, a Tabela `\ref{tab-rascunho}`{=latex} e a
Equação `\ref{eq-rascunho}`{=latex}.

![Arquitetura de exemplo](images/figura.png){#fig-rascunho width=50% source="Elaborado pelo autor."}

```{=latex}
\begin{equation}\label{eq-rascunho}
E = mc^2
\end{equation}
```

::: {source="Elaborado pelo autor."}

| Etapa | Valor |
|---|---|
| Coleta | 10 s |

: Resultados do rascunho {#tab-rascunho}

:::

## Blocos de código

Bloco Python numerado, como no editor:

```{.python .numberLines}
import re
# acentos: ação, coração
padrao = re.compile(r"\d{2,}")
```

Bloco sem linguagem: a classe neutra mantém o mesmo fundo e a quebra de linha
dos demais blocos.

```{.editmytex-plain}
saída do programa: "concluído" — tempo total de 12,4 s
resultado = processar(entrada_com_um_nome_bem_longo, parametro_adicional, opcao_de_configuracao, limite_superior, 2026)
```
