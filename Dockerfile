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
RUN pnpm --filter @acadoc/web build \
 && pnpm deploy --filter @acadoc/server --prod --legacy /out/server

# ---------- Runtime ----------
FROM node:24-trixie-slim AS runtime
ARG PANDOC_VERSION=3.14
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl \
      texlive-xetex texlive-latex-recommended texlive-latex-extra \
      texlive-publishers texlive-lang-portuguese texlive-fonts-recommended \
      texlive-fonts-extra lmodern fonts-lmodern librsvg2-bin poppler-utils \
 && curl -fsSL "https://github.com/jgm/pandoc/releases/download/${PANDOC_VERSION}/pandoc-${PANDOC_VERSION}-linux-amd64.tar.gz" \
      | tar xz --strip-components=2 -C /usr/local/bin "pandoc-${PANDOC_VERSION}/bin/pandoc" \
 && apt-get purge -y curl && apt-get autoremove -y && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    PORT=3000 \
    DATA_DIR=/data \
    PDF_ENGINE=xelatex \
    PANDOC_BIN=pandoc \
    TEMPLATES_DIR=/app/templates \
    WEB_DIST=/app/web

WORKDIR /app
COPY --from=build /out/server ./server
COPY --from=build /app/apps/web/dist ./web
COPY templates ./templates

RUN useradd --system --uid 10001 --home /data acadoc && mkdir -p /data && chown acadoc /data
USER acadoc
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
WORKDIR /app/server
CMD ["node_modules/.bin/tsx", "src/main.ts"]
