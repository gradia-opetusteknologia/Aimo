# syntax=docker/dockerfile:1.6
# Kiinnitetty Node-tag
ARG NODE_IMAGE=node:24.14-alpine

# Vaihe: yhteinen pohja
FROM ${NODE_IMAGE} AS base
WORKDIR /app

# Vaihe: npm-riippuvuudet (cache: vain lockit)
FROM base AS deps
COPY ProcessingApp/package.json ProcessingApp/package-lock.json ./
RUN npm ci

# Vaihe: jaetut @ostu-paketit
FROM base AS shared-build
COPY shared ./shared
WORKDIR /app/shared
RUN npm ci
RUN npm run build

# Vaihe: React Router -build
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY ProcessingApp/ .
COPY --from=shared-build /app/shared /shared
RUN npm run build
ARG BUILD_TIMESTAMP="2000-01-01T00:00:00Z"
RUN echo "$BUILD_TIMESTAMP" > /build-timestamp.txt

# Vaihe: tuotanto (vain prod-deps)
FROM ${NODE_IMAGE} AS runner
ENV NODE_ENV=production
ENV PORT=8080
WORKDIR /app

# Apuohjelmat lokitus-/vianetsintäkonttiin
RUN apk add --no-cache curl procps less htop bind-tools net-tools

COPY ProcessingApp/package.json ProcessingApp/package-lock.json ./

COPY --from=shared-build /app/shared /shared

RUN npm ci --omit=dev

COPY ProcessingApp/server.js ./server.js
COPY ProcessingApp/server ./server
COPY --from=build /app/build ./build

COPY ProcessingApp/drizzle ./drizzle

# Create an empty writable cache directory for ePerusteet data.
RUN mkdir -p ./data/eperusteet && chown -R node:node ./data

COPY --from=build /build-timestamp.txt /build-timestamp.txt

USER node

EXPOSE 8080

# sleep: Azure-logien herätys ennen nodea
CMD ["sh", "-c", "sleep 2 && BUILD_TIMESTAMP=$(cat /build-timestamp.txt 2>/dev/null) exec node server.js"]
