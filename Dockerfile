# Lowtide production image (TanStack Start + Nitro node-server).
# Build: docker build -t lowtide .
# Run:   docker run -p 3000:3000 -e COINGECKO_PRO_API_KEY=... lowtide
# Keys are runtime env only. Nothing secret is baked into the image.

# ---- build ----
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG SOURCE_COMMIT=""
ARG GIT_COMMIT=""
ENV SOURCE_COMMIT=$SOURCE_COMMIT GIT_COMMIT=$GIT_COMMIT
RUN npm run build && test -f .output/server/index.mjs

# ---- runtime ----
FROM node:20-bookworm-slim AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0
ARG SOURCE_COMMIT=""
ARG GIT_COMMIT=""
ENV SOURCE_COMMIT=$SOURCE_COMMIT GIT_COMMIT=$GIT_COMMIT
# curl: the platform healthcheck runs inside the container with curl.
RUN apt-get update && apt-get install -y --no-install-recommends tini curl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# .output is self-contained: Nitro traces and copies the node_modules the server needs.
COPY --from=build --chown=node:node /app/.output ./.output
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD curl -fsS "http://127.0.0.1:${PORT:-3000}/api/health" >/dev/null || exit 1
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", ".output/server/index.mjs"]
