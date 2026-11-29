# syntax=docker/dockerfile:1
#
# Tri slike iz jednog Dockerfile-a:
#   docker build --target web    -t app-web .
#   docker build --target worker -t app-worker .    (samo za JOBS_DRIVER=pgboss)
# Migracije: docker run --rm -e DATABASE_URL=... app-web node scripts/migrate.mjs

FROM node:22-alpine AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app

# ---- zavisnosti ----
FROM base AS deps
RUN apk add --no-cache libc6-compat
COPY package.json package-lock.json ./
RUN npm ci

# ---- build (web + worker) ----
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Tajne ne ulaze u sliku; env se validira pri pokretanju (fail-fast u instrumentation.ts).
RUN SKIP_ENV_VALIDATION=1 npm run build && npm run build:worker

# ---- web ----
FROM base AS web
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 APP_ROOT=/app
RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs app \
 && mkdir -p /app/.data && chown app:nodejs /app/.data
COPY --from=builder --chown=app:nodejs /app/.next/standalone ./
COPY --from=builder --chown=app:nodejs /app/.next/static ./.next/static
COPY --from=builder --chown=app:nodejs /app/public ./public
# Migracije rade iz iste slike (koriste samo drizzle-orm i postgres).
COPY --from=builder --chown=app:nodejs /app/drizzle ./drizzle
COPY --from=builder --chown=app:nodejs /app/scripts/migrate.mjs ./scripts/migrate.mjs
COPY --from=builder --chown=app:nodejs /app/node_modules/drizzle-orm ./node_modules/drizzle-orm
COPY --from=builder --chown=app:nodejs /app/node_modules/postgres ./node_modules/postgres
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]

# ---- worker (jedan samostalan fajl, bez node_modules) ----
FROM base AS worker
ENV NODE_ENV=production APP_ROOT=/app
RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs app \
 && mkdir -p /app/.data && chown app:nodejs /app/.data
COPY --from=builder --chown=app:nodejs /app/dist ./dist
USER app
# SIGTERM: poslovi u toku se završavaju (do 20 s) pre gašenja.
STOPSIGNAL SIGTERM
CMD ["node", "--enable-source-maps", "dist/worker.mjs"]
