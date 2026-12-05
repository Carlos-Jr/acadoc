#!/bin/sh
# Verificação de compilação do Dockerfile.
#
# Compila documentos de exemplo com o Pandoc e os templates da imagem. Em
# produção o motor é o pdflatex (TeX Live do apt); a variável PDF_ENGINE
# permite rodar a mesma verificação localmente com o Tectonic.
#
# Falha (encerra com erro) se qualquer PDF não for gerado, o que interrompe o
# build da imagem.
set -eu

PANDOC="${PANDOC_BIN:-pandoc}"
TEMPLATES="${TEMPLATES_DIR:-/app/templates}"
WORK="${SMOKE_WORKDIR:-/tmp/editmytex-smoke}"
BASE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

MOTOR="${PDF_ENGINE:-pdflatex}"
if [ "$MOTOR" = "tectonic" ]; then
  MOTOR="${TECTONIC_BIN:-tectonic}"
fi

rm -rf "$WORK"
mkdir -p "$WORK/images"

# Figura PNG mínima (16x16) para não guardar binário no contexto de build.
base64 -d > "$WORK/images/figura.png" <<'PNG'
iVBORw0KGgoAAAANSUhEUgAAABAAAAAQAQAAAAA3iMLMAAAAIGNIUk0AAHomAACAhAAA+gAAAIDoAAB1
MAAA6mAAADqYAAAXcJy6UTwAAAACYktHRAAB3YoTpAAAAAd0SU1FB+oLDwIxNyncxdAAAAAldEVYdGRh
dGU6Y3JlYXRlADIwMjYtMTEtMTVUMDI6NDk6NTUrMDA6MDAHX135AAAAJXRFWHRkYXRlOm1vZGlmeQAy
MDI2LTExLTE1VDAyOjQ5OjU1KzAwOjAwdgLlRQAAACh0RVh0ZGF0ZTp0aW1lc3RhbXAAMjAyNi0xMS0x
NVQwMjo0OTo1NSswMDowMCEXxJoAAAAVSURBVAjXY/j/n+H/f4YDzIQRWCUAn00RHdn6w4YAAAAASUVO
RK5CYII=
PNG

for arquivo in conteudo.md conteudo-en.md codigo.md rascunho.md referencias.bib; do
  cp "$BASE/$arquivo" "$WORK/$arquivo"
done

# O Pandoc roda o motor no diretório atual; é dele que os caminhos relativos
# das imagens (images/figura.png) são resolvidos, como no compilador.
cd "$WORK"

verificar_pdf() {
  arquivo=$1
  if [ ! -s "$arquivo" ]; then
    echo "ERRO: o PDF não foi gerado: $arquivo" >&2
    return 1
  fi
  if [ "$(head -c 5 "$arquivo")" != "%PDF-" ]; then
    echo "ERRO: o arquivo gerado não é um PDF: $arquivo" >&2
    return 1
  fi
}

# compilar <nome> <template> <termos> <metadados> <corpo> <divisao> <duas-colunas> <csl> [tema-codigo] [metadados-extra]
compilar() {
  nome=$1
  template=$2
  termos=$3
  metadados=$4
  corpo=$5
  divisao=$6
  duasColunas=$7
  csl=$8
  temaCodigo=${9:-}
  metadadosExtra=${10:-}
  saida="$WORK/$nome.pdf"

  echo "→ $nome ($template, $MOTOR)"

  # Estilo do realce dos blocos de código: um nome do Pandoc (tango, kate…)
  # ou `gray`, que usa o tema próprio do editMytex em templates/.
  destaque=''
  if [ "$temaCodigo" = "gray" ]; then
    destaque="--highlight-style=$TEMPLATES/code-gray.theme"
  elif [ -n "$temaCodigo" ]; then
    destaque="--highlight-style=$temaCodigo"
  fi

  extra=''
  if [ -n "$metadadosExtra" ]; then
    extra="--metadata-file=$BASE/$metadadosExtra"
  fi

  if ! EDITMYTEX_TWO_COLUMN="$duasColunas" "$PANDOC" "$corpo" \
      --from markdown \
      --standalone \
      --citeproc \
      --template "$TEMPLATES/$template" \
      --metadata-file "$BASE/$termos" \
      --metadata-file "$BASE/$metadados" \
      $extra \
      --bibliography "$WORK/referencias.bib" \
      --csl "$TEMPLATES/csl/$csl" \
      --lua-filter "$TEMPLATES/latex-source.lua" \
      --top-level-division "$divisao" \
      --resource-path="$WORK:$WORK/images" \
      $destaque \
      --pdf-engine="$MOTOR" \
      --output "$saida" 2>"$WORK/$nome.log"; then
    echo "ERRO: falha ao compilar $nome com $MOTOR:" >&2
    cat "$WORK/$nome.log" >&2
    return 1
  fi

  verificar_pdf "$saida"
}

compilar dissertacao academic.latex termos-pt.yaml dissertacao.yaml conteudo.md \
  chapter 0 associacao-brasileira-de-normas-tecnicas.csl
compilar artigo-sbc artigo-sbc.latex termos-pt.yaml artigo-sbc.yaml conteudo.md \
  section 0 associacao-brasileira-de-normas-tecnicas.csl
compilar artigo-ieee artigo-ieee.latex termos-pt.yaml artigo-ieee.yaml conteudo.md \
  section 1 ieee.csl
compilar ingles academic.latex termos-en.yaml ingles.yaml conteudo-en.md \
  section 0 apa.csl
compilar dissertacao-numerico academic.latex termos-pt.yaml dissertacao.yaml conteudo.md \
  chapter 0 associacao-brasileira-de-normas-tecnicas-numerico.csl
compilar dissertacao-rodape academic.latex termos-pt.yaml dissertacao-rodape.yaml conteudo.md \
  chapter 0 associacao-brasileira-de-normas-tecnicas.csl
# Blocos de código: Python numerado, SQL e texto simples, com um tema colorido.
compilar codigo-tango academic.latex termos-pt.yaml dissertacao.yaml codigo.md \
  chapter 0 associacao-brasileira-de-normas-tecnicas.csl tango codigo.yaml
# O tema próprio de tons de cinza também precisa existir no diretório de templates.
compilar codigo-cinza academic.latex termos-pt.yaml dissertacao.yaml codigo.md \
  chapter 0 associacao-brasileira-de-normas-tecnicas.csl gray codigo.yaml
# "PDF rápido (rascunho)": template simples, sem capa nem pré-textuais.
compilar rascunho rascunho.latex termos-pt.yaml rascunho.yaml rascunho.md \
  section 0 associacao-brasileira-de-normas-tecnicas.csl gray

echo "Verificação concluída: 9 PDFs gerados com $MOTOR."
