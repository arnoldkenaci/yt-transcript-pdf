# syntax=docker/dockerfile:1

# ---------------------------------------------------------------- build stage
FROM node:22-slim AS build

# better-sqlite3 is a native module; it needs a toolchain if no prebuilt binary
# matches this platform.
RUN apt-get update && apt-get install -y --no-install-recommends \
      python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Chromium comes from apt in the runtime stage instead — skip Puppeteer's own
# ~200MB download here too, it would just be discarded.
ENV PUPPETEER_SKIP_DOWNLOAD=true
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true

COPY package.json package-lock.json* ./
COPY server/package.json ./server/
COPY web/package.json ./web/
RUN npm ci

COPY . .
RUN npm run build

RUN npm prune --omit=dev

# ----------------------------------------------------------- runtime stage
FROM node:22-slim AS runtime

ENV NODE_ENV=production
WORKDIR /app

# `chromium` pulls in every shared library Puppeteer's headless browser needs,
# which is far less fragile on Debian than hand-listing ~30 lib packages.
# yt-dlp ships as a single self-contained binary — no Python runtime needed.
RUN apt-get update && apt-get install -y --no-install-recommends \
      chromium ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
    && chmod a+rx /usr/local/bin/yt-dlp

ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium

# Run unprivileged. The node image already ships a `node` user.
RUN mkdir -p /data && chown -R node:node /data

COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/server/dist ./server/dist
COPY --from=build --chown=node:node /app/server/package.json ./server/package.json
COPY --from=build --chown=node:node /app/web/dist ./web/dist

USER node

# SQLite + generated PDFs live on a mounted volume so they survive redeploys.
VOLUME ["/data"]
ENV DATABASE_PATH=/data/app.db
ENV PDF_DIR=/data/pdfs
ENV PORT=3001
EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:3001/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/dist/src/index.js"]
