# Introdução

Este documento de verificação reúne os recursos que o editMytex usa na geração
do PDF: citação [@vaswani2017], nota de rodapé[^nota], figura, tabela com
legenda, equação numerada, sigla e caracteres Unicode.

A sigla ABNT (Associação Brasileira de Normas Técnicas) aparece expandida na
primeira ocorrência, como no texto produzido pelo editor.

Texto com [sublinhado]{.underline}, [realce]{.mark} e ~~texto riscado~~ — os três
dependem do pacote soul.

Caracteres Unicode: aspas “curvas” e ‘simples’, travessão —, meia-risca –,
reticências…, comparações ≤ ≥ ≠ ≈, operações ± × ÷ −, temperatura 25 °C,
micrograma 5 µg, setas → ← ↔, infinito ∞, somatório ∑, integral ∫, raiz √,
pertence ∈, letras gregas α β γ δ ε θ λ μ π σ φ ω e maiúsculas Γ Δ Θ Λ Ξ Π Σ Φ Ψ Ω.

[^nota]: Nota de rodapé de verificação.

## Equação

```{=latex}
\begin{equation}\label{eq-verificacao}
E = mc^2
\end{equation}
```

A Equação `\ref{eq-verificacao}`{=latex} é numerada automaticamente.

## Figura

![Figura de verificação](images/figura.png){#fig-verificacao width=40% source="Elaborado pelo autor."}

## Tabela

| Métrica | Valor |
|---------|-------|
| Tempo   | 12 s  |
| Memória | 48 MB |

: Tabela de verificação {#tab-verificacao source="Dados da pesquisa."}

## Quadro

Ver o Quadro `\ref{qua-verificacao}`{=latex}, separado da Tabela `\ref{tab-verificacao}`{=latex}.

::: {.quadro source="Elaborado pelo autor."}

| Método | Característica |
|--------|----------------|
| Flotação | Separação por hidrofobicidade |
| Peneiramento | Separação por tamanho |

: Quadro de verificação {#qua-verificacao}

:::

## Conclusão

Texto final com acentuação: ação, coração, análise, jurídico, órgão, sequência.
