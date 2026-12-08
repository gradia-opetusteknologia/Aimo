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
 * TanStack Startin server-funktiokutsut osuvat polkuun `/_serverFn/<base64>`,
 * jossa base64(url) sisältää JSONin `{ file, export }`. Tämä moduuli purkaa
 * deskriptorin ja johtaa siitä kolme asiaa:
 *  - ihmisluettavan lokileiman (`describeServerFn`),
 *  - pyyntökohtaisen kokorajan (`bodyLimitForUrl`), jotta migroidut
 *    istunto-/haastattelu- ja teemarungot eivät putoa 16 KB:n oletukseen,
 *  - tiedon siitä, voiko Start purkaa kutsun (`onPurettavaServerFnPyynto`).
 *
 * Logiikka on eriytetty `app/server.ts`:stä puhtaaksi, riippumattomaksi
 * moduuliksi (vain `Buffer`), jotta se on yksikkötestattavissa ilman
 * Hono-/SSR-/Bun-entryn sivuvaikutuksia. Kaikki dekoodaus on fail-safe:
 * virheellinen tai vajaa syöte ei koskaan heitä, vaan palautuu turvalliseen
 * oletukseen (`null` / pienin kokoraja).
 */

/** Oletuskokoraja tavallisille pyynnöille (16 KB). */
export const MAX_BODY_BYTES = 16 * 1024;
/**
 * Keskeneräisen istunnon ja haastattelun rungot ovat huomattavasti
 * suurempia kuin tavallinen CRUD-pyyntö. Sallitaan näille 1 MB.
 *
 * Sama raja koskee kaikkia päätepisteitä, jotka kuljettavat koko
 * opiskelijaprofiilin: Oma opintopolku -tuonnin jälkeen profiili sisältää
 * YTO-sääntömoottorin lähdedatan (`ytoLahteet`), jolloin runko on helposti
 * kymmeniä kilotavuja eikä mahdu 16 KB:n oletukseen.
 */
export const MAX_SESSION_BODY_BYTES = 1024 * 1024;
/**
 * Teeman tallennus sisältää logot base64-koodattuna (topbar/report/favicon),
 * joten salli suurempi runko (4 MB).
 */
export const MAX_THEME_BODY_BYTES = 4 * 1024 * 1024;

/** Polun osa, jonka jälkeen seuraa base64url-koodattu deskriptori. */
const MARKER = "/_serverFn/";

/** Puretun deskriptorin muoto (vain käytetyt kentät). */
export type ServerFnDescriptor = { file?: string; export?: string };

/**
 * Purkaa `/_serverFn/<base64url>`-deskriptorin polusta TAI täydestä URL:sta.
 * Pätkii pois mahdollisen query/hash-osan ennen base64url→base64-normalisointia.
 *
 * Palauttaa `null`, jos:
 *  - polku ei ole server-funktiokutsu (markkeria ei löydy),
 *  - deskriptoriosa on tyhjä, tai
 *  - base64/JSON-dekoodaus epäonnistuu (vioittunut syöte).
 */
export function decodeServerFnDescriptor(pathOrUrl: string): ServerFnDescriptor | null {
  const idx = pathOrUrl.indexOf(MARKER);
  if (idx === -1) return null;
  let encoded = pathOrUrl.slice(idx + MARKER.length);
  const sep = encoded.search(/[?#]/);
  if (sep !== -1) encoded = encoded.slice(0, sep);
  if (!encoded) return null;
  try {
    const normalized = encoded.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(Buffer.from(normalized, "base64").toString("utf-8")) as ServerFnDescriptor;
  } catch {
    return null;
  }
}

/**
 * Onko polku server-funktiokutsu ilman tunnistetta (`/_serverFn/` tai
 * `/_serverFn//…`)? Start kaatuu tällaiseen jo ennen request middlewarea.
 */
export function onTunnisteetonServerFnPolku(pathname: string): boolean {
  return pathname.startsWith(MARKER) && !pathname.slice(MARKER.length).split("/")[0];
}

/** Onko teksti jäsennettävissä JSONiksi. */
export function onJson(teksti: string): boolean {
  try {
    JSON.parse(teksti);
    return true;
  } catch {
    return false;
  }
}

/**
 * Voiko TanStack Start purkaa server-funktiokutsun? Start hakee funktion
 * tunnisteella ja jäsentää syötteen (GET: `payload`-parametri, muuten JSON-runko)
 * ennen funktion omaa middlewarea ja vastaa vioittuneeseen syötteeseen 500:lla.
 *
 * Tarkistaa vain muodon samoilla ehdoilla kuin Start: tunniste purkautuu
 * `{ file, export }`-deskriptoriksi ja syöte on JSONia. Tuntemattoman funktion ja
 * serovalin rakennevirheet havaitsee vasta Start. Runko luetaan kopiosta, joten
 * Start saa sen ehjänä.
 */
export async function onPurettavaServerFnPyynto(request: Request): Promise<boolean> {
  const meta = decodeServerFnDescriptor(request.url);
  if (typeof meta?.file !== "string" || typeof meta.export !== "string") return false;
  const metodi = request.method.toUpperCase();
  const contentType = request.headers.get("content-type") ?? "";
  if (
    contentType.includes("multipart/form-data") ||
    contentType.includes("application/x-www-form-urlencoded")
  ) {
    return metodi !== "GET";
  }
  if (metodi === "GET") {
    const payload = new URL(request.url).searchParams.get("payload");
    return !payload || onJson(payload);
  }
  if (!contentType.includes("application/json")) return true;
  return onJson(await request.clone().text());
}

/**
 * Koodaa deskriptorin (`{ file, export }`) takaisin `base64url`-muotoon, eli on
 * `decodeServerFnDescriptor`-funktion käänteisoperaatio.
 *
 * Tätä käytetään `tanstackStart({ serverFns: { generateFunctionId } })`-optiona:
 * TanStack tuottaa dev-tilassa juuri tämän muodon, mutta TUOTANTOKÄÄNNÖKSESSÄ
 * funktion id putoaa SHA256-heksahashiin (ks. start-plugin-core compiler), jolloin
 * `decodeServerFnDescriptor` ei pysty purkamaan sitä ja `serverFnBodyLimit` putoaa
 * 16 KB:n oletukseen — esim. teeman tallennus (favicon/logot) kaatuu silloin
 * 413:een. Antamalla saman koodauksen myös tuotantoon kokorajat tunnistetaan
 * funktion nimestä ympäristöstä riippumatta.
 */
export function encodeServerFnId(descriptor: ServerFnDescriptor): string {
  return Buffer.from(JSON.stringify(descriptor), "utf-8").toString("base64url");
}

/**
 * Pyyntökohtainen kokoraja server-funktiokutsuille. Palauttaa `null`, jos polku
 * ei ole server-funktiokutsu (jolloin kutsuja soveltaa HTTP-reittien rajoja).
 * Tunnistamaton tai vioittunut deskriptori johtaa turvalliseen oletukseen
 * (`MAX_BODY_BYTES`).
 */
export function serverFnBodyLimit(url: string): number | null {
  if (url.indexOf(MARKER) === -1) return null;
  const fn = decodeServerFnDescriptor(url)?.export ?? "";
  // 4 MB: teeman tallennus (logot base64-koodattuna).
  if (fn.includes("saveThemeAdminFn")) return MAX_THEME_BODY_BYTES;
  // 1 MB: istunto-, haastattelu- ja profiilirungot.
  if (
    fn.includes("saveIstuntoFn") ||
    fn.includes("aloitaHaastatteluFn") ||
    fn.includes("kayttajanViestiFn") ||
    fn.includes("tarkistaOpiskelijaFn")
  ) {
    return MAX_SESSION_BODY_BYTES;
  }
  return MAX_BODY_BYTES;
}

/**
 * Pyyntökohtainen kokoraja mille tahansa URL:lle: ensin server-funktiot, sitten
 * jäljelle jäävät (varmuuden vuoksi säilytetyt) `/api/*`-substringit, muutoin
 * oletus.
 */
export function bodyLimitForUrl(url: string): number {
  const serverFnLimit = serverFnBodyLimit(url);
  if (serverFnLimit !== null) return serverFnLimit;
  if (url.includes("/api/admin/teema")) return MAX_THEME_BODY_BYTES;
  if (
    url.includes("/api/istunto") ||
    url.includes("/api/aloitaHaastattelu") ||
    url.includes("/api/kayttajanViesti") ||
    url.includes("/api/tarkistaOpiskelija")
  ) {
    return MAX_SESSION_BODY_BYTES;
  }
  return MAX_BODY_BYTES;
}

/**
 * Ihmisluettava leima server-funktiopolulle lokitusta varten
 * (esim. `admin/teema.tsx#getThemeFn`). Palauttaa `null`, jos polku ei ala
 * markkerilla tai deskriptoria ei voi purkaa → kutsuja lokittaa raa'an polun.
 */
export function describeServerFn(path: string): string | null {
  if (!path.startsWith(MARKER)) return null;
  const meta = decodeServerFnDescriptor(path);
  if (!meta) return null;
  const file = (meta.file ?? "").replace(/^\/app\/routes\//, "").replace(/\?.*$/, "");
  const fn = (meta.export ?? "").replace(/_createServerFn_handler$/, "");
  if (!file && !fn) return null;
  return `${file || "?"}#${fn || "?"}`;
}
