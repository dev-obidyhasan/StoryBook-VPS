# syntax=docker/dockerfile:1.7
FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
COPY package*.json ./
COPY prisma ./prisma
COPY scripts ./scripts
RUN --mount=type=cache,target=/root/.npm,sharing=locked npm ci

FROM dependencies AS builder
COPY tsconfig.json ./
COPY src ./src
COPY assets ./assets
RUN npx prisma generate && npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=5000
RUN apt-get update && apt-get install -y --no-install-recommends dumb-init ca-certificates \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --gid 1001 nodejs && useradd --uid 1001 --gid nodejs --create-home nodejs
COPY package*.json ./
COPY prisma ./prisma
COPY scripts ./scripts
RUN --mount=type=cache,target=/root/.npm,sharing=locked npm ci --omit=dev --ignore-scripts \
  && npm rebuild bcrypt sharp @napi-rs/canvas \
  && npm cache clean --force
COPY --from=builder --chown=nodejs:nodejs /app/dist ./dist
COPY --from=builder --chown=nodejs:nodejs /app/assets ./assets
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma/client ./node_modules/@prisma/client
COPY --from=builder /app/node_modules/@pdf-lib/fontkit ./node_modules/@pdf-lib/fontkit
RUN mkdir -p /app/storage/uploads /app/storage/generated /app/storage/characters /app/storage/pdfs /app/storage/temp \
  && chown -R nodejs:nodejs /app/storage
USER nodejs
EXPOSE 5000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:5000/api/health/ready',r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/dumb-init", "--"]
CMD ["node", "dist/server.js"]
