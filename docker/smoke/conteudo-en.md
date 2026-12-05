# Introduction

This verification document gathers the features the editMytex uses to build a
PDF: a citation [@vaswani2017], a footnote[^nota], a figure, a table with a
caption, a numbered equation, an acronym and Unicode characters.

The acronym PDF (Portable Document Format) is spelled out on its first
occurrence, as in the text produced by the editor.

Text with [underlined]{.underline}, [highlighted]{.mark} and ~~struck out~~ —
all three rely on the soul package.

Unicode characters: “curly” and ‘single’ quotes, em dash —, en dash –,
ellipsis…, comparisons ≤ ≥ ≠ ≈, operators ± × ÷ −, temperature 25 °C,
microgram 5 µg, arrows → ← ↔, infinity ∞, summation ∑, integral ∫, root √,
belongs to ∈, Greek letters α β γ δ ε θ λ μ π σ φ ω and capitals Γ Δ Θ Λ Ξ Π Σ Φ Ψ Ω.

[^nota]: Verification footnote.

## Equation

```{=latex}
\begin{equation}\label{eq-verificacao}
E = mc^2
\end{equation}
```

Equation `\ref{eq-verificacao}`{=latex} is numbered automatically.

## Figure

![Verification figure](images/figura.png){#fig-verificacao width=40% source="Prepared by the author."}

## Table

| Metric  | Value |
|---------|-------|
| Time    | 12 s  |
| Memory  | 48 MB |

: Verification table {#tab-verificacao source="Survey data."}

## Conclusion

Closing text with accents and punctuation: naïve coöpération, résumé, Ångström.
