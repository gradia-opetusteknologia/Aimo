# syntax=docker/dockerfile:1.6
# Kiinnitetty Bun-tag
ARG BUN_IMAGE=oven/bun:1.4.5-alpine

# Vaihe: yhteinen pohja
FROM ${BUN_IMAGE} AS base
WORKDIR /app

# Vaihe: jaetut @ostu-paketit (rakennetaan dist)
FROM base AS shared-build
COPY shared ./shared
WORKDIR /app/shared
# Bunin tarball-purku voi epaonnistua satunnaisesti (esim. @rolldown/binding-*),
# joten yritetaan asennusta muutaman kerran ennen kuin build kaatuu.
RUN bun install --frozen-lockfile \
 || (echo "bun install epaonnistui, yritetaan uudelleen (1/2)..." && rm -rf node_modules && bun install --frozen-lockfile) \
 || (echo "bun install epaonnistui, yritetaan uudelleen (2/2)..." && rm -rf node_modules && bun install --frozen-lockfile)
RUN bun run build

# Vaihe: Bun-riippuvuudet (cache: vain lockit + shared)
FROM base AS deps
COPY ProcessingApp/package.json ProcessingApp/bun.lock ./
# file:../shared/* -riippuvuudet ratkeavat hakemistosta /shared
COPY --from=shared-build /app/shared /shared
# Bunin tarball-purku voi epaonnistua satunnaisesti (esim. @rolldown/binding-*),
# joten yritetaan asennusta muutaman kerran ennen kuin build kaatuu.
RUN bun install --frozen-lockfile \
 || (echo "bun install epaonnistui, yritetaan uudelleen (1/2)..." && rm -rf node_modules && bun install --frozen-lockfile) \
 || (echo "bun install epaonnistui, yritetaan uudelleen (2/2)..." && rm -rf node_modules && bun install --frozen-lockfile)

# Vaihe: TanStack Start -build
FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY ProcessingApp/ .
COPY --from=shared-build /app/shared /shared
RUN bun run build
ARG BUILD_TIMESTAMP="2000-01-01T00:00:00Z"
RUN echo "$BUILD_TIMESTAMP" > /build-timestamp.txt
ARG APP_VERSION=""
RUN echo "$APP_VERSION" > /app-version.txt

# Vaihe: tuotanto (vain prod-deps)
FROM ${BUN_IMAGE} AS runner
ENV NODE_ENV=production
ENV PORT=8080
# Dev/test-ympäristöjen Opintopolku-fikstuurit: kun AJONAIKAINEN ympäristömuuttuja
# HELPER_SHOW_OPINTOPOLKU_FIXTURES=true (Container App -asetus, ks. bicep), palvelin
# sallii `fixture:<nimi>`-syötteen myös NODE_ENV=production -moodissa. Sama image
# toimii kaikissa ympäristöissä; oikeassa tuotannossa lippu jätetään pois (false).
WORKDIR /app

# Apuohjelmat lokitus-/vianetsintäkonttiin
RUN apk add --no-cache curl procps less htop bind-tools net-tools

COPY ProcessingApp/package.json ProcessingApp/bun.lock ./

COPY --from=shared-build /app/shared /shared

# Bunin tarball-purku voi epaonnistua satunnaisesti, joten yritetaan uudelleen.
RUN bun install --frozen-lockfile --production \
 || (echo "bun install epaonnistui, yritetaan uudelleen (1/2)..." && rm -rf node_modules && bun install --frozen-lockfile --production) \
 || (echo "bun install epaonnistui, yritetaan uudelleen (2/2)..." && rm -rf node_modules && bun install --frozen-lockfile --production)

# TanStack Start -build: palvelin dist/server/server.js, client dist/client/*
COPY --from=build /app/dist ./dist

# Drizzle-migraatiot luetaan ajonaikana (run-migrations.js)
COPY ProcessingApp/drizzle ./drizzle

# Synteettiset Opintopolku-fikstuurit (read-only). Palvelin lukee ne oletuksena
# polusta `<cwd>/test/fixtures/koski` kun `fixture:<nimi>` on käytössä; ks.
# HELPER_SHOW_OPINTOPOLKU_FIXTURES (ajonaikainen env) ja jakolinkkiClient.ts.
COPY ProcessingApp/test/fixtures/koski ./test/fixtures/koski

# Create an empty writable cache directory for ePerusteet data.
RUN mkdir -p ./data/eperusteet && chown -R bun:bun ./data

COPY --from=build /build-timestamp.txt /build-timestamp.txt
COPY --from=build /app-version.txt /app-version.txt

USER bun

EXPOSE 8080

# sleep: Azure-logien herätys ennen Bunia
CMD ["sh", "-c", "sleep 2 && BUILD_TIMESTAMP=$(cat /build-timestamp.txt 2>/dev/null) APP_VERSION=$(cat /app-version.txt 2>/dev/null) exec bun ./dist/server/server.js"]
