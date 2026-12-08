# syntax=docker/dockerfile:1
# One image definition, two runtime targets: `app` (Next.js) and `worker` (BullMQ).

FROM node:24-alpine AS base
RUN corepack enable && corepack prepare pnpm@11.11.0 --activate
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY prisma ./prisma
RUN pnpm install --frozen-lockfile

FROM deps AS source
COPY . .
RUN pnpm prisma generate

# ---- Next.js web app ----
FROM source AS build
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM build AS app
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["pnpm", "start"]

# ---- Background workers (no Next.js build needed) ----
FROM source AS worker
ENV NODE_ENV=production
RUN mkdir -p /app/storage/ai-uploads && chown -R node:node /app/storage
USER node
CMD ["pnpm", "worker"]

# ---- One-shot migrations ----
FROM deps AS migrate
CMD ["pnpm", "prisma", "migrate", "deploy"]
