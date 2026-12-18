# Safon API — build context is the repo root (see docker-compose.prod.yml)
FROM node:22-alpine
WORKDIR /app
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile
ENV NODE_ENV=production
EXPOSE 3001
# Boot: apply drizzle migrations (idempotent; creates tables on a fresh DB),
# then start. tsx runs the TypeScript sources directly (no separate build step).
CMD ["sh", "-c", "pnpm --filter @safon/db exec drizzle-kit migrate && pnpm --filter @safon/api start"]
