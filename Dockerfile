# syntax=docker/dockerfile:1

FROM oven/bun:1 AS deps
WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

FROM deps AS build
WORKDIR /app

COPY . .
RUN bun run build

FROM oven/bun:1-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    DATABASE_URL=/app/data/budget.sqlite

# The adapter's default request body limit of 512K is too small for maintenance photos.
ENV BODY_SIZE_LIMIT=12M

COPY package.json bun.lock ./
RUN bun install --production --frozen-lockfile && rm -rf /tmp/*

COPY --from=build /app/build ./build
COPY drizzle ./drizzle
COPY scripts ./scripts
COPY src/lib/server ./src/lib/server

EXPOSE 3000

CMD ["sh", "-c", "bun run db:migrate && exec bun build/index.js"]
