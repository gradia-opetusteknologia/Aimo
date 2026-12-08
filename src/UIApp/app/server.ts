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
 * fetch-handlerin ympärille ja säilyttää Phase 1:n middlewaret:
 * tietoturvaotsakkeet, nopeusrajoitin, kokorajat, Easy Auth -ohjaus,
 * hallintapuun assettiportti ja pakkaus, sekä staattisten asetien tarjoilu.
 *
 * Pyyntökohtainen CSP-nonce ja per-request i18next ratkaistaan Startin
 * request-middlewaressa (`app/start.ts`) ja SSR muodostetaan
 * `app/ssr/streamHandler.tsx`:llä (nonce-injektio + CSP-otsake).
 */

import { logger } from "@ostu/utils";
import { createStartHandler } from "@tanstack/react-start/server";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { serveStatic } from "hono/bun";
import { compress } from "hono/compress";
import { getAdminPathPrefix, isAdminPathname } from "~/admin/adminPathPrefix";
import {
  ANON_OID_COOKIE,
  anonAccessAllowed,
  anonCookieHeader,
  logAnonIdentityCreated,
  newAnonOid,
  readAnonOid,
  warnAnonAccess,
} from "~/auth/anonAccess";
import {
  EASY_AUTH_PUUTTUU_OTSAKE,
  easyAuthTila,
  ilmanIdentiteettiotsakkeita,
  kaynnistaEasyAuthKoetin,
  luotetaankoIdentiteettiotsakkeisiin,
  onEasyAuthKoetinpolku,
} from "~/auth/easyAuthTila";
import { assertAzureContainerAppEnv, isOnContainerApps } from "~/env/azureEnv";
import streamHandler from "~/ssr/streamHandler";
import { startAccessibilityStatementWarmup } from "../server/accessibilityStatement.server";
import {
  bodyLimitForUrl,
  describeServerFn,
  onTunnisteetonServerFnPolku,
} from "../server/serverFnDescriptor";
import { startThemeWarmup } from "../server/theme.server";

// Bun-vahti: tämä sovellus on tarkoitettu ajettavaksi vain Bunilla, ei Nodella.
if (!(globalThis as { Bun?: unknown }).Bun) {
  // eslint-disable-next-line no-console
  console.error("Tämä sovellus on ajettava Bunilla (esim. `bun run start`), ei Nodella.");
  process.exit(1);
}

// Validoi ajonaikaiset asetukset ja lämmitä välimuistit heti käynnistyksessä.
if (import.meta.env.SSR) {
  // Validoi hallintaprefiksi (`AIMO_ADMIN_PATH_PREFIX`) heti
  // käynnistyksessä: virheellinen arvo kaataa palvelimen ennen pyyntöjen
  // käsittelyä (fail-closed) eikä vasta router-rewriten kutsussa.
  getAdminPathPrefix();
  assertAzureContainerAppEnv();
  warnAnonAccess();
  // Lämmitä teema- ja saavutettavuusseloste-välimuistit taustalla
  // ProcessingAppista. Ei-blokkaava: ei estä käynnistystä eikä
  // kaada prosessia, vaikka ProcessingApp olisi tilapäisesti tavoittamattomissa
  // (retry + backoff).
  startThemeWarmup();
  startAccessibilityStatementWarmup();
  if (isOnContainerApps()) kaynnistaEasyAuthKoetin(process.env.CONTAINER_APP_HOSTNAME);
}

const startFetch = createStartHandler(streamHandler);

const DEVELOPMENT = process.env.NODE_ENV === "development";

// Pyyntökohtaiset kokorajat ja `/_serverFn/`-deskriptorin tulkinta on eriytetty
// puhtaaseen `../server/serverFnDescriptor`-moduuliin (yksikkötestattavissa).

// --- Easy Auth (Azure Container Apps) ---------------------------------------
const ON_CONTAINER_APPS =
  typeof process.env.CONTAINER_APP_NAME === "string" && process.env.CONTAINER_APP_NAME.length > 0;

function requestHasEasyAuthIdentity(header: (name: string) => string | undefined): boolean {
  return (
    header("x-ms-client-principal") != null ||
    header("x-ms-client-principal-id") != null ||
    header("x-ms-client-principal-name") != null
  );
}

// --- Hallintapaneelin web-resurssien rooliportti ----------------------------
const ADMIN_ROLE_CLAIM_TYPES = [
  "roles",
  "http://schemas.microsoft.com/ws/2008/06/identity/claims/role",
];
const ADMIN_ROLE = (process.env.AIMO_ADMIN_ROLE || "Admin").trim();

function requestHasAdminRole(principalHeader: string | undefined): boolean {
  // Anonyymissa testikäytössä hallintapuu on kokonaan pois; älä anna
  // `AIMO_ALLOW_MOCK_AUTH`:n vuotaa hallinta-assetteja.
  if (anonAccessAllowed()) return false;
  if (principalHeader) {
    try {
      const principal = JSON.parse(Buffer.from(principalHeader, "base64").toString("utf-8"));
      const claims = Array.isArray(principal?.claims) ? principal.claims : [];
      return claims.some(
        (c: { typ?: string; val?: string }) =>
          c &&
          typeof c.typ === "string" &&
          ADMIN_ROLE_CLAIM_TYPES.includes(c.typ) &&
          typeof c.val === "string" &&
          c.val
            .split(",")
            .map((s) => s.trim())
            .includes(ADMIN_ROLE),
      );
    } catch {
      return false;
    }
  }
  // Ei Easy Auth -otsaketta. Fail-closed tuotannossa.
  if (process.env.AIMO_ALLOW_MOCK_AUTH === "true") return true;
  if (process.env.NODE_ENV === "production") return false;
  return !ON_CONTAINER_APPS;
}

// --- Yksinkertainen kiintean ikkunan nopeusrajoitin (vain tuotanto) ---------
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 200;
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

const app = new Hono();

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
});

// Kevyt logitus, ohitetaan onnistunut /health. Server-funktiopolut puretaan
// luettavaksi (`/_serverFn (admin/teema.tsx#getThemeFn)`), jottei lokissa näy
// vain läpinäkymätöntä base64-tunnistetta.
app.use(async (c, next) => {
  await next();
  if (c.req.path === "/health" && c.res.status < 400) return;
  const serverFn = describeServerFn(c.req.path);
  const label = serverFn ? `/_serverFn (${serverFn})` : c.req.path;
  logger.info(`${c.req.method} ${label} ${c.res.status}`);
});

// Nopeusrajoitin (vain tuotanto).
if (!DEVELOPMENT) {
  app.use(async (c, next) => {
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

// Pyynnön URL- ja otsakekokorajat.
app.use(async (c, next) => {
  const url = c.req.url;
  if (url.length > 2048) return c.body(null, 414);
  const headerSize = JSON.stringify([...new Headers(c.req.raw.headers).entries()]).length;
  if (headerSize > 16 * 1024) return c.body(null, 400);
  // Pyyntökohtainen runkokoraja. `bodyLimit` tarkistaa sekä `Content-Length`-otsakkeen
  // ETTÄ varsinaisen virran tavumäärän (chunked-pyyntö tai valheellinen Content-Length
  // ei ohita rajaa) ja kääräisee `c.req.raw`:n uudelleen, jonka
  // TanStack Start -handler lukee.
  return bodyLimit({
    maxSize: bodyLimitForUrl(url),
    onError: (ctx) => ctx.json({ error: "Payload too large" }, 413),
  })(c, next);
});

// Easy Auth -otsakkeisiin luotetaan vain, kun kirjautumissivuvaunu on sovelluksen edessä
// (T-7, ks. `~/auth/easyAuthTila`). Sivuvaunu käsittelee koetinpolun itse, joten
// sovellukselle asti päätynyt pyyntö todistaa sen puuttuvan.
app.use(async (c, next) => {
  if (ON_CONTAINER_APPS && onEasyAuthKoetinpolku(c.req.path)) {
    easyAuthTila.merkitsePuuttuvaksi("pyyntö koetinpolkuun päätyi sovellukselle");
    return c.text("Service Unavailable", 503, {
      [EASY_AUTH_PUUTTUU_OTSAKE]: "1",
      "Cache-Control": "no-store",
    });
  }
  if (!luotetaankoIdentiteettiotsakkeisiin()) {
    const headers = ilmanIdentiteettiotsakkeita(c.req.raw.headers);
    if (headers) c.req.raw = new Request(c.req.raw, { headers });
  }
  return next();
});

// TILAPÄINEN anonyymi testikäyttö (ei tuotantoon, ks. `~/auth/anonAccess`): anna
// jokaiselle selaimelle oma `aimo-anon-oid`, jotta kokeilijat eivät näe toistensa
// istuntoja. Eväste lisätään myös KÄSILLÄ OLEVAN pyynnön otsakkeisiin (kuten
// `bodyLimit` tekee rungolle), jolloin jo ensimmäinen SSR-render käyttää oikeaa
// tunnistetta eikä tarvita uudelleenohjausta — näin ei voi syntyä
// ohjaussilmukkaa, jos selain hylkää evästeet.
app.use(async (c, next) => {
  if (!anonAccessAllowed()) return next();
  if (readAnonOid(c.req.raw)) return next();
  const accept = c.req.header("accept") || "";
  if (c.req.method !== "GET" || !accept.includes("text/html")) return next();

  const oid = newAnonOid();
  logAnonIdentityCreated(oid);
  const headers = new Headers(c.req.raw.headers);
  const existing = headers.get("cookie");
  headers.set(
    "cookie",
    existing ? `${existing}; ${ANON_OID_COOKIE}=${oid}` : `${ANON_OID_COOKIE}=${oid}`,
  );
  c.req.raw = new Request(c.req.raw, { headers });

  await next();
  const secure =
    new URL(c.req.url).protocol === "https:" || c.req.header("x-forwarded-proto") === "https";
  c.res.headers.append("Set-Cookie", anonCookieHeader(oid, secure));
});

// Easy Auth: ohjaa autentikoimaton ylätason HTML-navigointi kirjautumiseen.
app.use(async (c, next) => {
  if (!ON_CONTAINER_APPS) return next();
  // Tilapäinen ohitus, ei tuotantoon (ks. `~/auth/anonAccess`): alustan Easy Auth
  // on tällöin pois, joten `/.auth/login/aad`-osoitetta ei ole eikä sinne saa ohjata.
  if (anonAccessAllowed()) return next();
  if (requestHasEasyAuthIdentity((n) => c.req.header(n))) return next();
  const pathValue = c.req.path;
  if (pathValue.startsWith("/.auth") || pathValue === "/health") return next();
  // Julkinen raportointirajapinta on Easy Authin `excludedPaths`-listalla
  // eikä saa identiteettiotsakkeita; sen API-avainvarmennus tehdään
  // reittikäsittelijässä (raportointiProxy), joten ohita HTML-login-ohjaus
  // tässä — muuten selain joutuisi login-silmukkaan.
  if (pathValue.startsWith("/api/raportointi")) return next();
  const accept = c.req.header("accept") || "";
  if (c.req.method !== "GET" || !accept.includes("text/html")) return next();
  const target = pathValue.startsWith("/") ? pathValue + (new URL(c.req.url).search || "") : "/";
  return c.redirect(`/.auth/login/aad?post_login_redirect_uri=${encodeURIComponent(target)}`, 302);
});

// Tilapäisessä anonyymissa testikäytössä (ei tuotantoon, ks. `~/auth/anonAccess`)
// hallintakäyttöliittymä on kokonaan pois: hallintapuu ja sen client-chunkit
// vastaavat 404:llä, jottei paneelin olemassaolo paljastu. Admin-server-funktiot
// torjuu `adminFnMiddleware` (403), koska anonyymi käyttäjä ei saa koskaan
// `Admin`-roolia.
app.use(async (c, next) => {
  if (!anonAccessAllowed()) return next();
  const pathValue = c.req.path;
  if (pathValue.startsWith("/assets/admin/") || isAdminPathname(pathValue, getAdminPathPrefix())) {
    return c.text("Not Found", 404);
  }
  return next();
});

// Hallintapaneelin assettien rooliportti (vain pääkäyttäjille). Hallinta-reitin
// client-chunkit emitoidaan `dist/client/assets/admin/*`-polkuun (ks. vite.config).
app.use("/assets/admin/*", async (c, next) => {
  if (requestHasAdminRole(c.req.header("x-ms-client-principal"))) return next();
  return c.text("Forbidden", 403);
});

// Pakkaa SSR-/BFF-vastaukset.
app.use(compress());

// Staattiset client-assetit (tuotanto). Kehityksessä Vite tarjoilee assetit
// ennen tätä middlewarea, joten tiedostohaku menee ohi (next()).
app.use("*", serveStatic({ root: "./dist/client" }));

// TanStack Start ei matchaa polkuja, joissa polkusegmentissä on piste (esim.
// `openapi.json` → SSR + "Only HTML requests are supported here"). Rekisteröi
// raportointirajapinnan `.json`-pääte suoraan Honolla ennen Start-handleria.
app.get("/api/raportointi/openapi.json", async (c) => {
  const { proxyRaportointi } = await import("../server/raportointiProxy.server");
  return proxyRaportointi(c.req.raw, "/api/external/openapi.json");
});

// Tunnisteeton server-funktiokutsu kaatuisi Startissa ennen `serverFnPyyntoPortti`a
// (ks. `app/start.ts`) ja päätyisi 500:aan, vaikka vika on pyynnössä.
app.use(async (c, next) => {
  if (!onTunnisteetonServerFnPolku(new URL(c.req.url).pathname)) return next();
  return c.json({ error: "Bad Request" }, 400, { "Cache-Control": "no-store" });
});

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
