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

// HUOM: Tämä moduuli ladataan myös TanStackin reittikartan rakennusvaiheessa
// (`vite.config.ts` `virtualRouteConfig`), jonka vite-node-loaderissa `~`-alias EI
// ole käytettävissä. Pidä tämä tiedosto siksi täysin riippumattomana (ei
// `~`-importteja) eikä se saa lukea `window`/`process` moduulitasolla.

/**
 * KANONINEN, KÄÄNNÖSAIKAINEN hallintaprefiksi. Tämä polku on paistettu TanStackin
 * staattiseen reittipuuhun (`vite.config.ts` `virtualRouteConfig` + reittien
 * kovakoodattu `createFileRoute("/hallinta/...")`). Reititin matchaa AINA tähän
 * polkuun; julkinen, ajonaikainen prefiksi (`AIMO_ADMIN_PATH_PREFIX`) kytketään
 * tähän router-rewritella (ks. `app/router.tsx`).
 *
 * ÄLÄ muuta tätä ilman että muutat samalla reittipuun polut (kaikki
 * `app/routes/admin/*` `createFileRoute`-tunnisteet + `vite.config.ts`).
 */
export const CANONICAL_ADMIN_PATH_PREFIX = "hallinta";

/** Oletus julkiselle prefiksille = kanoninen polku. */
const DEFAULT_ADMIN_PATH_PREFIX = CANONICAL_ADMIN_PATH_PREFIX;

/**
 * Varatut polut, joita prefiksi ei saa olla. Estää päällekkäisyyden sovelluksen
 * muiden reittien kanssa.
 */
const RESERVED_PREFIXES = new Set([
  "api",
  "assets",
  "health",
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
  "logout",
]);

/**
 * Validoi hallintapaneelin URL-prefiksin: sallitut merkit `[a-z0-9-]`, pituus
 * 3–32, ei ala/pääty yhdysmerkkiin, ei varattujen polkujen joukossa.
 */
export function isValidAdminPathPrefix(value: string): boolean {
  if (value.length < 3 || value.length > 32) return false;
  if (!/^[a-z0-9-]+$/.test(value)) return false;
  if (value.startsWith("-") || value.endsWith("-")) return false;
  if (RESERVED_PREFIXES.has(value)) return false;
  return true;
}

let cachedPrefix: string | null = null;

/** Selaimeen SSR:ssä injektoitu julkinen prefiksi (ks. `app/routes/__root.tsx`). */
declare global {
  interface Window {
    __AIMO_ADMIN_PATH_PREFIX__?: string;
  }
}

/**
 * Lukee julkisen prefiksin RAAKA-arvon ajonaikaisesta lähteestä:
 * - palvelin (Bun/SSR + server fns): `process.env.AIMO_ADMIN_PATH_PREFIX`
 * - selain: SSR:n injektoima `window.__AIMO_ADMIN_PATH_PREFIX__`
 *
 * Selaimessa ei ole `process.env`:ä, joten arvo tulee aina palvelimelta (joka on
 * jo validoinut sen). Jos arvoa ei ole, palautetaan `undefined` → oletusprefiksi.
 */
function readRawPrefix(): string | undefined {
  if (typeof window !== "undefined") {
    return typeof window.__AIMO_ADMIN_PATH_PREFIX__ === "string"
      ? window.__AIMO_ADMIN_PATH_PREFIX__
      : undefined;
  }
  if (typeof process !== "undefined") {
    return process.env.AIMO_ADMIN_PATH_PREFIX;
  }
  return undefined;
}

/**
 * Palauttaa hallintakäyttöliittymän **julkisen** URL-prefiksin
 * (`AIMO_ADMIN_PATH_PREFIX`, oletus `hallinta`). Arvo on **ajonaikainen**
 * (Container Appin ympäristömuuttuja): jos sitä ei ole määritelty, käytetään
 * oletusta. Validoidaan ensimmäisellä lukukerralla; virheellinen arvo aiheuttaa
 * käynnistys-/ajonaikaisen virheen (fail-closed). Tämä prefiksi kytketään
 * kiinteään kanoniseen reittiin router-rewritella (`app/router.tsx`).
 */
export function getAdminPathPrefix(): string {
  if (cachedPrefix) return cachedPrefix;
  const raw = readRawPrefix()?.trim();
  const prefix = raw && raw.length > 0 ? raw.toLowerCase() : DEFAULT_ADMIN_PATH_PREFIX;
  if (!isValidAdminPathPrefix(prefix)) {
    throw new Error(
      `Invalid AIMO_ADMIN_PATH_PREFIX "${raw}": must match [a-z0-9-], length 3-32, ` +
        `no leading/trailing hyphen, and not a reserved path.`,
    );
  }
  cachedPrefix = prefix;
  return prefix;
}

/**
 * Onko annettu polku hallintapuun alla? Vertaa sekä **kanoniseen** sisäiseen
 * polkuun (jota reitittimen `useLocation()` käyttää rewriten jälkeen) että
 * **julkiseen** prefiksiin (selaimen URL). Näin tunnistus toimii riippumatta
 * siitä, kummasta lähteestä `pathname` on peräisin.
 */
export function isAdminPathname(pathname: string, publicPrefix: string): boolean {
  const matches = (p: string) => !!p && (pathname === `/${p}` || pathname.startsWith(`/${p}/`));
  return matches(CANONICAL_ADMIN_PATH_PREFIX) || matches(publicPrefix);
}
