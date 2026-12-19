FROM node:24-alpine

WORKDIR /app

COPY package.json server.mjs db.mjs ./
COPY public ./public
COPY scripts ./scripts

RUN mkdir -p /app/data && chown -R node:node /app

USER node

ENV NODE_ENV=production \
    PORT=3456 \
    HOST=0.0.0.0 \
    DB_PATH=/app/data/trollbuilds.db \
    TRUST_PROXY=true

EXPOSE 3456
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3456) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.mjs"]
