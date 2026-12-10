FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS build
WORKDIR /app
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json tsconfig.base.json ./
COPY packages/contracts/package.json ./packages/contracts/
COPY packages/shared/package.json ./packages/shared/
COPY apps/worker/package.json ./apps/worker/
RUN pnpm install --frozen-lockfile --filter @automator/worker...

COPY packages/contracts ./packages/contracts
COPY packages/shared ./packages/shared
COPY apps/worker ./apps/worker
RUN pnpm --filter @automator/worker... build
RUN pnpm --filter @automator/worker --prod deploy /prod/worker

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN addgroup -S automator && adduser -S automator -G automator
COPY --from=build --chown=automator:automator /prod/worker ./
USER automator
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "dist/index.js"]
