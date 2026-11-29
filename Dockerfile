# Stage 1: production dependencies.
FROM node:22-bookworm-slim AS dependencies

WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./

RUN npm ci --omit=dev --no-audit --no-fund \
    && npm cache clean --force

# Stage 2: minimal application runtime.
FROM node:22-bookworm-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production \
    PORT=4000 \
    UPLOADS_DIR=/app/uploads \
    LOGS_DIR=/app/logs

COPY --from=dependencies --chown=root:root \
    /app/node_modules ./node_modules

COPY --chown=root:root package.json package-lock.json ./
COPY --chown=root:root src ./src

RUN chmod -R a-w /app/src /app/node_modules \
    && chmod a-w /app/package.json /app/package-lock.json \
    && mkdir -p /app/uploads/users \
                /app/uploads/orders \
                /app/uploads/deliveries \
                /app/logs \
    && chown -R node:node /app/uploads /app/logs \
    && chmod 750 /app/uploads \
                 /app/uploads/users \
                 /app/uploads/orders \
                 /app/uploads/deliveries \
                 /app/logs

USER node

VOLUME ["/app/uploads", "/app/logs"]

EXPOSE 4000

HEALTHCHECK --interval=10s --timeout=5s --start-period=45s --retries=5 \
    CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/api/health', { signal: AbortSignal.timeout(4000) }).then(response => process.exit(response.status === 200 ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "src/server.js"]
