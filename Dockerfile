# syntax=docker/dockerfile:1

# ---------- Build ----------
FROM node:24-trixie-slim AS build
WORKDIR /app
RUN corepack enable
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @editmytex/web build \
 && pnpm deploy --filter @editmytex/server --prod --legacy /out/server

# ---------- Runtime ----------
FROM node:24-trixie-slim AS runtime
ARG PANDOC_VERSION=3.14
# Pacotes do TeX Live usados pelos templates com pdflatex (templates/*.latex
# e o template padrão do Pandoc):
#   texlive-latex-base         pdflatex, fontenc, inputenc, textcomp, hyperref,
#                              bookmark, graphicx, calc, amsmath, geometry,
#                              etoolbox, mathptmx (psnfss)
#   texlive-latex-recommended  xcolor, caption, longtable/booktabs/array,
#                              fancyvrb, framed, xurl, footnotehyper, parskip,
#                              microtype, memoir (base da classe abntex2),
#                              fontspec/unicode-math (motor xelatex)
#   texlive-latex-extra        upquote, titlesec, newunicodechar, fvextra
#                              (quebra de linhas longas nos blocos de código)
#   texlive-plain-generic      soul (\hl, \ul, \st do Pandoc)
#   texlive-publishers         abntex2 e IEEEtran
#   texlive-lang-portuguese    babel-portugues (brazilian)
#   texlive-fonts-recommended  fontes URW/Times e pacotes psnfss
#   texlive-xetex              motor alternativo (PDF_ENGINE=xelatex)
#   lmodern/fonts-lmodern      Latin Modern em T1 (pdflatex) e OpenType (XeTeX)
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl \
      texlive-xetex texlive-latex-base texlive-latex-recommended texlive-latex-extra \
      texlive-plain-generic texlive-publishers texlive-lang-portuguese \
      texlive-fonts-recommended lmodern fonts-lmodern \
      librsvg2-bin poppler-utils \
 && curl -fsSL "https://github.com/jgm/pandoc/releases/download/${PANDOC_VERSION}/pandoc-${PANDOC_VERSION}-linux-amd64.tar.gz" \
      | tar xz --strip-components=2 -C /usr/local/bin "pandoc-${PANDOC_VERSION}/bin/pandoc" \
 && apt-get purge -y curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data \
    PDF_ENGINE=pdflatex \
    PANDOC_BIN=pandoc \
    TEMPLATES_DIR=/app/templates \
    WEB_DIST=/app/web

WORKDIR /app
COPY --from=build /out/server ./server
COPY --from=build /app/apps/web/dist ./web
COPY templates ./templates

# Verificação de compilação: os documentos de exemplo de docker/smoke são
# gerados com o Pandoc, os templates e o pdflatex desta imagem. O build falha
# se algum PDF não for produzido; os artefatos são removidos na mesma camada.
COPY docker/smoke ./docker-smoke
RUN PDF_ENGINE=pdflatex sh ./docker-smoke/verificar.sh \
 && rm -rf ./docker-smoke /tmp/editmytex-smoke

RUN useradd --system --uid 10001 --home /data editmytex && mkdir -p /data && chown editmytex /data
USER editmytex
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
WORKDIR /app/server
CMD ["node_modules/.bin/tsx", "src/main.ts"]
