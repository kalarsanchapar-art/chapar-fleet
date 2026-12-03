# ─────────────────────────────────────────────────────────────
#  CHAPAR Fleet — تصویر کانتینر
#  برای «سرویس کانتینر ابر آروان» یا هر میزبان Docker
#  مرحله ۱: ساخت رابط کاربری (Vite)   مرحله ۲: اجرای سرور Node
# ─────────────────────────────────────────────────────────────

FROM node:22-slim AS build

WORKDIR /app

COPY package.json ./
RUN npm install --no-audit --no-fund

COPY tsconfig.json tsconfig.node.json tsconfig.typecheck.json vite.config.ts index.html ./
COPY src ./src
RUN npm run build

# ─────────────────────────────────────────────────────────────

FROM node:22-slim AS runtime

ENV NODE_ENV=production \
    PORT=8080 \
    DB_PORT=3306 \
    DB_NAME=chapar \
    DB_AUTO_SCHEMA=1 \
    UPLOAD_DIR=/app/uploads \
    TRUST_PROXY=1

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force

COPY server ./server
COPY --from=build /app/dist ./dist
RUN mkdir -p /app/uploads && chown -R node:node /app/uploads

USER node

EXPOSE 8080

# بررسی سلامت روی مسیر بدون دیتابیس تا با قطعی موقت دیتابیس، کانتینر ری‌استارت نشود.
HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/ping').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/index.mjs"]
