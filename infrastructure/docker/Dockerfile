# Imagen única para web, worker y migraciones (monorepo pnpm).
FROM node:24-slim AS app
RUN npm install -g pnpm@10.34.6 && npm cache clean --force
WORKDIR /app

# Dependencias primero (capa cacheable).
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/ai/package.json packages/ai/
COPY packages/contracts/package.json packages/contracts/
COPY packages/core/package.json packages/core/
COPY packages/db/package.json packages/db/
COPY packages/media/package.json packages/media/
RUN pnpm install --frozen-lockfile

COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @autoria/web build && chown -R node:node /app/apps/web/.next

ENV NODE_ENV=production
USER node
EXPOSE 3000
