# Same Linux/Node ABI for native dependencies and runtime.
ARG NODE_IMAGE=node:24.16.0-bookworm-slim@sha256:2c87ef9bd3c6a3bd4b472b4bec2ce9d16354b0c574f736c476489d09f560a203
FROM ${NODE_IMAGE} AS dependencies
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM dependencies AS build
COPY index.html vite.config.js ./
COPY src/ ./src/
COPY public/ ./public/
# Vite loads the API plugin at build time, without opening a database.
COPY server/ ./server/
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    VOCALSHEET_HOST=0.0.0.0 \
    PORT=3000 \
    VOCALSHEET_DB=/var/lib/vocalsheet/workspace.sqlite \
    VOCALSHEET_MEDIA_DIR=/var/lib/vocalsheet/media
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json package-lock.json LICENSE ./
COPY server/ ./server/
COPY src/model.js src/data.js src/audio-artwork.js ./src/
COPY extension/musixmatch/ ./extension/musixmatch/
RUN mkdir -p /var/lib/vocalsheet && chown node:node /var/lib/vocalsheet
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/healthz', {signal: AbortSignal.timeout(4000)}).then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]
CMD ["node", "server/index.mjs"]
