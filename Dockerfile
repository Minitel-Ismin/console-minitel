# Image officielle node:24-alpine (index multi-arch amd64 + arm64) épinglée par empreinte SHA-256
# Vérifiée le 27/11/2026 sur Docker Hub (library/node:24-alpine)
ARG NODE_IMAGE=node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM ${NODE_IMAGE} AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build && npm prune --omit=dev

FROM ${NODE_IMAGE} AS runner
WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATA_DIR=/data \
    TZ=Europe/Paris \
    PROTOCOL_HEADER=x-forwarded-proto \
    HOST_HEADER=x-forwarded-host

# Fuseaux horaires (Europe/Paris) + utilisateur non-root dédié
RUN apk add --no-cache tzdata && \
    addgroup -g 1001 -S console && \
    adduser -u 1001 -S console -G console && \
    mkdir -p /data && \
    chown -R console:console /data /app

COPY --from=builder --chown=console:console /app/build ./build
COPY --from=builder --chown=console:console /app/node_modules ./node_modules
COPY --from=builder --chown=console:console /app/package.json ./package.json

USER console

# Port HTTP 3000 uniquement (le port 8080 est réservé au contrôleur Wi-Fi UniFi sur Isadora)
EXPOSE 3000
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:3000/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "build"]
