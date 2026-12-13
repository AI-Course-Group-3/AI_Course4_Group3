# ROMS final – one container: Express API + STOMP WebSocket + the built React client on port 3000.
# Replaces the old backend Dockerfile, client Dockerfile + nginx and the SQL Server container (SQLite file in a volume).
# Full Debian image: it already ships OpenSSL (needed by Prisma), so no apt-get step.
FROM node:22-bookworm AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm
WORKDIR /app
ENV NODE_ENV=production TZ=Asia/Ho_Chi_Minh PORT=3000
# prisma CLI and tsx are needed at start-up for `migrate deploy` and the first seed, so dev dependencies stay.
COPY --from=build /app /app
RUN chmod +x ops/docker-entrypoint.sh && mkdir -p /data && chown -R node:node /data /app/server
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 CMD node -e "fetch('http://localhost:3000/actuator/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["ops/docker-entrypoint.sh"]
