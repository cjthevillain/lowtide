# Lowtide production image (TanStack Start + Nitro node-server).
# Build: docker build -t lowtide .
# Run:   docker run -p 3000:3000 -v lowtide-data:/data -e COINGECKO_PRO_API_KEY=... (or COINGECKO_DEMO_API_KEY=...) \
#          -e VAPID_PUBLIC_KEY=... -e VAPID_PRIVATE_KEY=... -e VAPID_SUBJECT=... lowtide
# Keys are runtime env only. Nothing secret is baked into the image.
# Watch keeps its watches in LOWTIDE_DATA_DIR (/data here): mount a persistent volume there, or every deploy starts
# with no watches. One instance only: the watcher runs inside the server process.

# ---- build ----
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG SOURCE_COMMIT=""
ARG GIT_COMMIT=""
ENV SOURCE_COMMIT=$SOURCE_COMMIT GIT_COMMIT=$GIT_COMMIT
# Public origin for share links, social images and the Blink, built into the bundle (optional:
# --build-arg VITE_SITE_URL=https://your.domain). Not passed: each request's own origin is used.
ARG VITE_SITE_URL
RUN npm run build && test -f .output/server/index.mjs

# ---- runtime ----
FROM node:22-bookworm-slim AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    LOWTIDE_DATA_DIR=/data
ARG SOURCE_COMMIT=""
ARG GIT_COMMIT=""
ENV SOURCE_COMMIT=$SOURCE_COMMIT GIT_COMMIT=$GIT_COMMIT
# curl: the platform healthcheck runs inside the container with curl.
RUN apt-get update && apt-get install -y --no-install-recommends tini curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# .output is self-contained: Nitro traces and copies the node_modules the server needs.
COPY --from=build --chown=node:node /app/.output ./.output
# The hero video, streamed with byte ranges by the server from media/ under the working directory (src/server/media.ts).
COPY --from=build --chown=node:node /app/media ./media
# The Watch store (one 0600 file per watch). A new named volume takes this folder's owner, so node can write to it.
RUN mkdir -p /data && chown node:node /data && chmod 700 /data
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT:-3000}/api/health" >/dev/null || exit 1
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", ".output/server/index.mjs"]
