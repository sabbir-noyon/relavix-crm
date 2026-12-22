FROM node:24-bookworm-slim AS base
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV SCARF_ANALYTICS=false
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json

FROM base AS build
RUN npm ci --include=dev
COPY tsconfig.base.json ./
COPY apps/api/ apps/api/
COPY apps/web/ apps/web/
RUN npm run db:generate && npm run build

FROM base AS runtime
ENV NODE_ENV=production HOSTED_BIND_HOST=0.0.0.0
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/apps/api/dist/ apps/api/dist/
COPY --from=build /app/apps/web/dist/ apps/web/dist/
COPY infra/hosted-edge.mjs infra/hosted-edge.mjs
USER node
EXPOSE 10000
CMD ["node", "infra/hosted-edge.mjs"]
