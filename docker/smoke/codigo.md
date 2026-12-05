# Blocos de código

O editMytex gera o PDF dos blocos de código com o realce de sintaxe do Pandoc. O
bloco abaixo é Python com as linhas numeradas e um comentário acentuado.

```{.python .numberLines}
def media(valores):
    # média aritmética — ignora valores ausentes
    validos = [valor for valor in valores if valor is not None]
    return sum(validos) / len(validos) if validos else 0.0
```

Consulta SQL com realce e sem numeração:

```{.sql}
SELECT autor, COUNT(*) AS total
FROM referencia
WHERE ano >= 2020
GROUP BY autor
ORDER BY total DESC;
```

Um bloco sem linguagem (texto simples, sem realce), com aspas e uma linha
muito longa que precisa caber na margem mesmo em uma coluna estreita. A classe
neutra é a mesma que o editor gera para blocos sem linguagem:

```{.editmytex-plain}
saída do programa: "concluído" — tempo total de 12,4 s
resultado = processar(entrada_com_um_nome_bem_longo, parametro_adicional, opcao_de_configuracao, limite_superior, 2026)
```

Fim da amostra de código.
