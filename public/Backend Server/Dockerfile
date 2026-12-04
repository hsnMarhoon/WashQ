# ---------------------------------------------------------------------------
# WashQ API — production image
# ---------------------------------------------------------------------------
FROM node:22-alpine AS deps
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    PORT=5000 \
    APP_TIMEZONE=Asia/Riyadh \
    TZ=Asia/Riyadh
WORKDIR /app

RUN addgroup -S washq && adduser -S washq -G washq

COPY --from=deps /app/node_modules ./node_modules
COPY package*.json ./
COPY src ./src

USER washq
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" >/dev/null || exit 1

CMD ["node", "src/server.js"]
