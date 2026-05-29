# syntax=docker/dockerfile:1.6
# Kiinnitetty Node-tag
ARG NODE_IMAGE=node:24.14-alpine

# Vaihe: yhteinen pohja
FROM ${NODE_IMAGE} AS base
WORKDIR /app

# Vaihe: npm-riippuvuudet
FROM base AS deps
COPY UIApp/package.json UIApp/package-lock.json ./
RUN npm ci

# Vaihe: jaetut @ostu-paketit
FROM base AS shared-build
COPY shared ./shared
WORKDIR /app/shared
RUN npm ci
RUN npm run build

# Vaihe: build; VITE_* välittyvät käännökseen
FROM base AS build
ARG VITE_SHOW_STUDENT_PROFILES
ARG VITE_SHOW_ANSWER_ANALYSIS
ARG VITE_ALLOW_REGENERATE_REPORT
ARG VITE_SHOW_REPLY_SUGGESTIONS
ARG VITE_SHOW_RELATED_LABEL
ENV VITE_SHOW_STUDENT_PROFILES=${VITE_SHOW_STUDENT_PROFILES}
ENV VITE_SHOW_ANSWER_ANALYSIS=${VITE_SHOW_ANSWER_ANALYSIS}
ENV VITE_ALLOW_REGENERATE_REPORT=${VITE_ALLOW_REGENERATE_REPORT}
ENV VITE_SHOW_REPLY_SUGGESTIONS=${VITE_SHOW_REPLY_SUGGESTIONS}
ENV VITE_SHOW_RELATED_LABEL=${VITE_SHOW_RELATED_LABEL}
COPY --from=deps /app/node_modules ./node_modules
COPY UIApp/ .
COPY --from=shared-build /app/shared /shared
RUN npm run build
ARG BUILD_TIMESTAMP="2000-01-01T00:00:00Z"
RUN echo "$BUILD_TIMESTAMP" > /build-timestamp.txt

# Vaihe: tuotanto
FROM ${NODE_IMAGE} AS runner
ENV NODE_ENV=production
ENV PORT=8080
WORKDIR /app

RUN apk add --no-cache curl procps less htop bind-tools net-tools

COPY UIApp/package.json UIApp/package-lock.json ./

COPY --from=shared-build /app/shared /shared

RUN npm ci --omit=dev

COPY UIApp/server.js ./server.js
COPY --from=build /app/build ./build

COPY UIApp/public/fonts ./fonts

COPY --from=build /build-timestamp.txt /build-timestamp.txt

USER node

EXPOSE 8080

CMD ["sh", "-c", "sleep 2 && BUILD_TIMESTAMP=$(cat /build-timestamp.txt 2>/dev/null) exec node server.js"]
