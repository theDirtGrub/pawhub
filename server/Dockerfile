# PawHub home server. Node runs the TypeScript sources directly (no build step).
FROM node:24-slim

ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 DATA_DIR=/data
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY src ./src
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
COPY docker/pawhub-cli /usr/local/bin/pawhub-cli
RUN chmod 755 /usr/local/bin/entrypoint.sh /usr/local/bin/pawhub-cli

VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/api/v1/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

# Starts as root only to hand /data to PUID:PGID, then drops to that user.
ENTRYPOINT ["entrypoint.sh"]
CMD ["node", "--disable-warning=ExperimentalWarning", "src/main.ts"]
