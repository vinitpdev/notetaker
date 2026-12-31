# Web app. Build from the repository root: docker build -t my-notes .
FROM node:24-alpine AS build
WORKDIR /repo
RUN npm install -g pnpm@11.1.2
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
COPY packages/firebase/package.json packages/firebase/
COPY packages/ai/package.json packages/ai/
RUN pnpm install --frozen-lockfile --filter "@notetaker/web..."
COPY packages packages
COPY apps/web apps/web
RUN pnpm --filter "@notetaker/web..." build

# The MongoDB driver is the server's only runtime dependency; keep it at the locked version.
RUN mkdir /server && cd /server && npm init -y >/dev/null \
  && npm install --omit=dev --no-audit --no-fund \
    "mongodb@$(node -p "require('/repo/apps/web/node_modules/mongodb/package.json').version")"

FROM node:24-alpine
ENV NODE_ENV=production PORT=8080 DATA_DIR=/data
WORKDIR /app
COPY --from=build /repo/apps/web/package.json ./
COPY --from=build /server/node_modules ./node_modules
COPY --from=build /repo/apps/web/server ./server
COPY --from=build /repo/apps/web/dist ./dist
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
  CMD wget -qO- "http://127.0.0.1:$PORT/healthz" || exit 1
CMD ["node", "server/index.mjs"]
