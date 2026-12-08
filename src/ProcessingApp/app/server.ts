/**
 * SPDX-License-Identifier: LGPL-3.0-or-later
 * Copyright (C) 2025-2026 Atostek Oy
 *
 * This file is part of Aimo.
 *
 * Aimo is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Lesser General Public License as
 * published by the Free Software Foundation, either version 3 of the
 * License, or (at your option) any later version.
 *
 * Aimo is distributed in the hope that it will be useful, but
 * WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU
 * Lesser General Public License for more details.
 *
 * You should have received a copy of the GNU Lesser General Public
 * License along with Aimo. If not, see
 * <https://www.gnu.org/licenses/>.
 */

/**
 * TanStack Start -palvelinentry (Hono-in-front). Tämä moduuli on Startin
 * `server`-entry (auto-tunnistus `app/server.ts`), jonka oletusvienti on
 * `{ fetch }`. Sama entry ajetaan sekä kehityksessä (Viten dev-server kutsuu
 * `default.fetch`) että tuotannossa (Bun auto-serveaa käännetyn
 * `dist/server/server.js`:n oletusviennin perusteella). Hono kääritään Startin
 * fetch-handlerin ympärille: tietoturvaotsakkeet, nopeusrajoitin, kokorajat ja
 * pakkaus, sekä staattisten asetien tarjoilu tuotannossa.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import { logger } from "@ostu/utils";
import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { Hono } from "hono";
import { serveStatic } from "hono/bun";
import { compress } from "hono/compress";

// Bun-vahti: tämä sovellus on tarkoitettu ajettavaksi vain Bunilla, ei Nodella.
if (!(globalThis as { Bun?: unknown }).Bun) {
  // eslint-disable-next-line no-console
  console.error("Tämä sovellus on ajettava Bunilla (esim. `bun run start`), ei Nodella.");
  process.exit(1);
}

// Käynnistä palvelimen boot (env-validointi, ePerusteet-cache, migraatiot,
// checkpointer, pg-pool, drizzle, ajastettu siivous) heti entryn latautuessa.
// Tämä takaa dev/prod-pariteetin ja että migraatiot ajetaan ennen tarjoilua.
if (import.meta.env.SSR) {
  await import("./boot");
}

const startFetch = createStartHandler(defaultStreamHandler);

const DEVELOPMENT = process.env.NODE_ENV === "development";

// --- Pyyntökohtaiset kokorajat ----------------------------------------------
const MAX_BODY_BYTES = 16 * 1024;
const MAX_SESSION_BODY_BYTES = 1024 * 1024;
const MAX_PDF_BODY_BYTES = 16 * 1024 * 1024;
// Teeman tallennus sisältää logot base64-koodattuna (topbar/report/favicon),
// joten salli suurempi runko kuin tavalliset JSON-pyynnöt.
const MAX_THEME_BODY_BYTES = 4 * 1024 * 1024;

function bodyLimitForUrl(url: string): number {
  if (url.includes("/api/internal/raportit/oma/pdf")) return MAX_PDF_BODY_BYTES;
  if (url.includes("/api/internal/admin/teema")) return MAX_THEME_BODY_BYTES;
  if (
    url.includes("/api/internal/istunnot/oma") ||
    url.includes("/api/internal/raportit/oma") ||
    url.includes("/api/internal/aloitaHaastattelu") ||
    url.includes("/api/internal/kayttajanViesti") ||
    // Kuljettaa koko opiskelijaprofiilin, joka sisältää Opintopolku-tuonnin
    // jälkeen YTO-sääntömoottorin lähdedatan (`ytoLahteet`).
    url.includes("/api/internal/tarkistaOpiskelija")
  ) {
    return MAX_SESSION_BODY_BYTES;
  }
  return MAX_BODY_BYTES;
}

// --- Yksinkertainen kiintean ikkunan nopeusrajoitin (vain tuotanto) ---------
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimitExceeded(key: string): { limited: boolean; remaining: number; resetSec: number } {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { limited: false, remaining: RATE_LIMIT_MAX - 1, resetSec: RATE_LIMIT_WINDOW_MS / 1000 };
  }
  bucket.count += 1;
  const remaining = Math.max(0, RATE_LIMIT_MAX - bucket.count);
  const resetSec = Math.max(0, Math.ceil((bucket.resetAt - now) / 1000));
  return { limited: bucket.count > RATE_LIMIT_MAX, remaining, resetSec };
}

// --- Sisäinen jaettu salaisuus --------------------------------------------
// ProcessingApp:n ingress on `external: false`, mutta tavoitettavissa koko
// Container Apps -ympäristöstä. Kun `INTERNAL_AUTH_SECRET` on asetettu, sisäiset
// API-reitit (`/api/internal/*`) vaativat täsmäävän `x-internal-auth`-otsakkeen
// (jonka UIApp lähettää). Kun salaisuutta EI ole asetettu (paikallinen docker /
// kehitys), tarkistus ohitetaan, jotta sama image toimii ilman lisäkonfiguraatiota.
const INTERNAL_AUTH_SECRET = process.env.INTERNAL_AUTH_SECRET?.trim() || "";

/** Vakioaikainen salaisuusvertailu (sha256-tiivisteiden yli, ei vuoda pituutta). */
function internalSecretMatches(provided: string): boolean {
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(INTERNAL_AUTH_SECRET).digest();
  return timingSafeEqual(a, b);
}

const app = new Hono();

// Sisäisen jaetun salaisuuden portti (vain kun salaisuus on konfiguroitu).
if (INTERNAL_AUTH_SECRET) {
  app.use("/api/internal/*", async (c, next) => {
    if (!internalSecretMatches(c.req.header("x-internal-auth") || "")) {
      return c.json({ error: "Forbidden" }, 403);
    }
    return next();
  });
}

// Tietoturvaotsakkeet kaikkiin vastauksiin (myös staattiset assetit).
app.use(async (c, next) => {
  await next();
  const accept = c.req.header("accept") || "";
  if (accept.includes("text/html")) {
    c.header("Cache-Control", "no-store");
  }
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  if (!DEVELOPMENT) {
    c.header("Cross-Origin-Opener-Policy", "same-origin");
    c.header("Cross-Origin-Embedder-Policy", "require-corp");
  }
  c.header("Cross-Origin-Resource-Policy", "same-origin");
  if (!DEVELOPMENT && c.req.header("x-forwarded-proto") === "https") {
    c.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  // Content-Security-Policy. ProcessingApp on pääosin JSON-API: ne (suurin
  // hyökkäyspinta) lukitaan tiukasti `default-src 'none'`. HTML-sivut
  // (OpenAPI-dokumentaatio rapidocilla, SSR) tarvitsevat löysemmän politiikan;
  // ProcessingAppilla ei ole UIAppin nonce-pipelinea, joten tanstack-hydraation
  // inline-skripteille ja rapidocin tyyleille sallitaan 'unsafe-inline'.
  const contentType = c.res.headers.get("content-type") || "";
  if (contentType.includes("text/html")) {
    c.header(
      "Content-Security-Policy",
      [
        "default-src 'self'",
        "base-uri 'self'",
        "frame-ancestors 'none'",
        "form-action 'self'",
        "object-src 'none'",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        "style-src 'self' 'unsafe-inline'",
        "script-src 'self' 'unsafe-inline'",
        "connect-src 'self'",
      ].join("; "),
    );
  } else {
    c.header(
      "Content-Security-Policy",
      "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    );
  }
});

// Nopeusrajoitin (vain tuotanto). Varmennetut sisäiset kutsut ohitetaan: ne tulevat
// kaikki UIAppin osoitteesta, jolloin IP-avain jakaisi yhden kiintiön kaikkien
// käyttäjien kesken. Loppukäyttäjän IP:tä rajoittaa UIAppin oma rajoitin.
if (!DEVELOPMENT) {
  app.use(async (c, next) => {
    if (INTERNAL_AUTH_SECRET && c.req.path.startsWith("/api/internal/")) {
      return next();
    }
    const ip = (c.req.header("x-forwarded-for") || "").split(",")[0]?.trim() || "unknown";
    const { limited, remaining, resetSec } = rateLimitExceeded(ip);
    c.header("RateLimit-Limit", String(RATE_LIMIT_MAX));
    c.header("RateLimit-Remaining", String(remaining));
    c.header("RateLimit-Reset", String(resetSec));
    if (limited) {
      return c.text("Too many requests, please try again later.", 429);
    }
    return next();
  });
}

// Pyynnön koko- ja kokorajat.
app.use(async (c, next) => {
  const url = c.req.url;
  if (url.length > 2048) return c.body(null, 414);
  const headerSize = JSON.stringify([...new Headers(c.req.raw.headers).entries()]).length;
  if (headerSize > 16 * 1024) return c.body(null, 400);
  const cl = Number.parseInt(c.req.header("content-length") || "0", 10);
  if (Number.isFinite(cl) && cl > bodyLimitForUrl(url)) {
    return c.json({ error: "Payload too large" }, 413);
  }
  return next();
});

// Pakkaa SSR-/API-vastaukset.
app.use(compress());

// Staattiset client-assetit (tuotanto). Kehityksessä Vite tarjoilee assetit
// ennen tätä middlewarea, joten tiedostohaku menee ohi (next()).
app.use("*", serveStatic({ root: "./dist/client" }));

// Kaikki muu TanStack Startin käsittelijälle (server fns, server routes, SSR).
app.all("*", (c) => startFetch(c.req.raw));

// Globaali virhekäsittelijä: käsittelemättömät poikkeukset eivät saa vuotaa
// toteutusyksityiskohtia (stack/virheviesti) clientille. Täydet tiedot logataan
// palvelimella; vastaus on geneerinen.
app.onError((err, c) => {
  logger.error(`Käsittelemätön virhe ${c.req.method} ${c.req.path}:`, (err as Error)?.message);
  return c.json({ error: "Internal Server Error" }, 500);
});

export default {
  fetch: app.fetch,
  port: Number(process.env.PORT) || 3000,
  hostname: process.env.HOST || "0.0.0.0",
  idleTimeout: 120,
};
