FROM node:22-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production \
    PORT=4000 \
    UPLOADS_DIR=/app/uploads \
    LOGS_DIR=/app/logs

# Instalar exclusivamente dependencias de produccion.
COPY package.json package-lock.json ./

RUN npm ci --omit=dev --no-audit --no-fund \
    && npm cache clean --force

# Copiar exclusivamente el codigo de la aplicacion.
COPY --chown=root:root src ./src
RUN chmod -R a-w /app/src

# Preparar directorios de almacenamiento.
RUN mkdir -p /app/uploads/users \
             /app/uploads/orders \
             /app/logs \
    && chown -R node:node /app/uploads /app/logs \
    && chmod 750 /app/uploads \
                 /app/uploads/users \
                 /app/uploads/orders \
                 /app/logs

# Ejecutar sin privilegios de administrador.
USER node

# Almacenamiento persistente.
VOLUME ["/app/uploads", "/app/logs"]

EXPOSE 4000

# Comprobar disponibilidad de la API y MongoDB.
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:' + process.env.PORT + '/api/health', { signal: AbortSignal.timeout(4000) }).then(response => process.exit(response.status === 200 ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "start"]
