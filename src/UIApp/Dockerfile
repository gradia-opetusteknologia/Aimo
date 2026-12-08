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

# Vaihe: Bun-riippuvuudet
FROM base AS deps
COPY UIApp/package.json UIApp/bun.lock ./
# file:../shared/* -riippuvuudet ratkeavat hakemistosta /shared
COPY --from=shared-build /app/shared /shared
# Bunin tarball-purku voi epaonnistua satunnaisesti (esim. @rolldown/binding-*),
# joten yritetaan asennusta muutaman kerran ennen kuin build kaatuu.
RUN bun install --frozen-lockfile \
 || (echo "bun install epaonnistui, yritetaan uudelleen (1/2)..." && rm -rf node_modules && bun install --frozen-lockfile) \
 || (echo "bun install epaonnistui, yritetaan uudelleen (2/2)..." && rm -rf node_modules && bun install --frozen-lockfile)

# Vaihe: build
FROM base AS build
# HUOM: Ominaisuusliput (`HELPER_*`) ja hallintapaneelin URL-prefiksi
# (`AIMO_ADMIN_PATH_PREFIX`) ovat AJONAIKAISIA ympäristömuuttujia
# (Container App), EIVÄT build-argumentteja. Liput luetaan palvelimella ajossa
# (`process.env.HELPER_*`, ks. `app/routes/__root.tsx`) ja injektoidaan
# clientille, joten sama image toimii kaikissa ympäristöissä. Jätetään siksi
# tarkoituksella pois build-vaiheesta.
COPY --from=deps /app/node_modules ./node_modules
COPY UIApp/ .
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
WORKDIR /app

RUN apk add --no-cache curl procps less htop bind-tools net-tools

COPY UIApp/package.json UIApp/bun.lock ./

COPY --from=shared-build /app/shared /shared

# Bunin tarball-purku voi epaonnistua satunnaisesti, joten yritetaan uudelleen.
RUN bun install --frozen-lockfile --production \
 || (echo "bun install epaonnistui, yritetaan uudelleen (1/2)..." && rm -rf node_modules && bun install --frozen-lockfile --production) \
 || (echo "bun install epaonnistui, yritetaan uudelleen (2/2)..." && rm -rf node_modules && bun install --frozen-lockfile --production)

# TanStack Start -build: palvelin dist/server/server.js, client dist/client/*
COPY --from=build /app/dist ./dist

# PDF-fontit luetaan ajonaikana polusta /app/fonts (ks. app/pdf/fonts/registerFonts.ts)
COPY UIApp/public/fonts ./fonts

COPY --from=build /build-timestamp.txt /build-timestamp.txt
COPY --from=build /app-version.txt /app-version.txt

USER bun

EXPOSE 8080

CMD ["sh", "-c", "sleep 2 && BUILD_TIMESTAMP=$(cat /build-timestamp.txt 2>/dev/null) APP_VERSION=$(cat /app-version.txt 2>/dev/null) exec bun ./dist/server/server.js"]
