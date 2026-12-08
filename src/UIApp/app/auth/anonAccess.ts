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
 * ==========================================================================
 * VAROITUS: TARKOITUKSELLINEN AUTENTIKAATION OHITUS — EI TUOTANTOKÄYTTÖÖN.
 *
 * Tämä moduuli on olemassa vain, jotta test-ympäristöä voi antaa kokeiluun
 * ilman tunnuksia. Se on TILAPÄINEN: kun kokeilu on ohi, lippu otetaan pois
 * ympäristömuuttujista ja tämä moduuli poistetaan kutsupaikkoineen.
 *
 * Älä koskaan aseta `AIMO_AUTH_AZURE_ANON_ACCESS`-lippua tuotantoympäristöön
 * äläkä lisää sitä infrastruktuurikoodiin (bicep, deploy-skriptit) — silloin se
 * voisi levitä ympäristöstä toiseen huomaamatta. Lippu asetetaan käsin vain
 * test-ympäristön Container Appiin.
 * ==========================================================================
 *
 * Kaikki lipun logiikka on koottu tähän moduuliin, jotta koko ominaisuus voidaan
 * poistaa poistamalla tämä tiedosto ja sen kutsupaikat (`authUtils.ts`,
 * `server.ts`, `routes/logout.ts`).
 *
 * Kun `AIMO_AUTH_AZURE_ANON_ACCESS=true`, UIApp ei vaadi kirjautumista: jokainen
 * selain saa oman satunnaisen `EntraOid`:n `aimo-anon-oid`-evästeestä ja
 * pelkän `User`-roolin. `Admin`-roolia ei anneta koskaan, joten
 * hallintakäyttöliittymä pysyy suljettuna (ks. `server.ts`).
 *
 * Alustan Easy Auth on kytkettävä pois erikseen, sillä muuten alusta ohjaa
 * jokaisen tunnistautumattoman pyynnön kirjautumiseen ennen kuin sovelluskoodi
 * edes ajetaan.
 */

import { logger } from "@ostu/utils";

/** Evästeen nimi, jossa selainkohtainen anonyymi `EntraOid` säilytetään. */
export const ANON_OID_COOKIE = "aimo-anon-oid";

/** Anonyymille käyttäjälle näytettävä `EntraUpn`. */
export const ANON_UPN = "demo@aimo.test";

/**
 * Varalla käytettävä kiinteä `EntraOid`, jos evästettä ei saada asetettua
 * (esim. selain estää evästeet). Tällöin kaikki tällaiset kävijät jakavat saman
 * `AimoUserId`:n eli näkevät toistensa istunnot — hyväksyttävää testikäytössä,
 * mutta huomionarvoista.
 */
export const ANON_FALLBACK_OID = "00000000-0000-0000-0000-0000000000a0";

/** Evästeen voimassaolo sekunteina (30 vrk). */
const ANON_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;

/**
 * Onko anonyymi pääsy sallittu? Tosi vain kun `AIMO_AUTH_AZURE_ANON_ACCESS` on
 * täsmälleen `"true"`. Lippu asetetaan käsin Container Appin ympäristömuuttujaksi
 * eikä sitä ole missään infrastruktuurikoodissa.
 *
 * **Turvalukko:** lippu ei kelpaa, jos Container Appin nimi päättyy `-prod`.
 * Näin väärään ympäristöön kopioitu ympäristömuuttuja ei voi avata tuotantoa.
 * Hylkäys kirjataan lokiin käynnistyksessä (`warnAnonAccess`).
 */
export function anonAccessAllowed(): boolean {
  if (!anonAccessRequested()) return false;
  return !onProductionApp();
}

/** Onko lippu asetettu (riippumatta siitä kelpaako se tässä ympäristössä)? */
function anonAccessRequested(): boolean {
  return process.env.AIMO_AUTH_AZURE_ANON_ACCESS?.trim().toLowerCase() === "true";
}

/** Onko suoritusympäristö tuotantosovellus (Container Appin nimi päättyy `-prod`)? */
function onProductionApp(): boolean {
  const appName = process.env.CONTAINER_APP_NAME?.trim().toLowerCase() || "";
  return appName.endsWith("-prod");
}

/** UUID-muoto, joka hyväksytään evästeestä (estää mielivaltaisen arvon injektoinnin). */
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Lukee anonyymin `EntraOid`:n `aimo-anon-oid`-evästeestä. Palauttaa `null`, jos
 * evästettä ei ole tai sen arvo ei ole kelvollinen UUID.
 */
export function readAnonOid(request: Request): string | null {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== ANON_OID_COOKIE) continue;
    const value = part.slice(separator + 1).trim();
    return UUID_PATTERN.test(value) ? value : null;
  }
  return null;
}

/** Arpoo uuden anonyymin `EntraOid`:n. */
export function newAnonOid(): string {
  return crypto.randomUUID();
}

/**
 * Rakentaa `Set-Cookie`-otsakkeen arvon anonyymille `EntraOid`:lle. `Secure`
 * asetetaan vain HTTPS-pyynnöille, jotta lippua voi kokeilla myös paikallisesti
 * `http://localhost`-osoitteessa (selain hylkäisi `Secure`-evästeen).
 */
export function anonCookieHeader(oid: string, secure: boolean): string {
  return (
    `${ANON_OID_COOKIE}=${oid}; Path=/; HttpOnly; SameSite=Lax; ` +
    `Max-Age=${ANON_COOKIE_MAX_AGE}${secure ? "; Secure" : ""}`
  );
}

const BANNER_RULE = "=".repeat(78);

/**
 * Kirjoittaa käynnistyksessä näkyvän bannerin, kun anonyymi pääsy on päällä.
 * Avoin ympäristö ei saa jäädä huomaamatta lokivirrasta.
 *
 * Jos lippu on asetettu tuotantosovellukseen, turvalukko on hylännyt sen — se
 * kirjataan virheenä, jotta väärään ympäristöön päätynyt asetus huomataan.
 */
export function warnAnonAccess(): void {
  if (!anonAccessRequested()) return;

  const appName = process.env.CONTAINER_APP_NAME?.trim() || "(ei Container Apps)";

  if (onProductionApp()) {
    logger.error(
      [
        BANNER_RULE,
        "VIRHE: AIMO_AUTH_AZURE_ANON_ACCESS=true on asetettu TUOTANTOSOVELLUKSEEN",
        `  Sovellus: ${appName}`,
        "  Lippu on HYLÄTTY: kirjautuminen ja roolitarkistukset ovat normaalisti",
        "  voimassa. Poista ympäristömuuttuja tästä sovelluksesta.",
        BANNER_RULE,
      ].join("\n"),
    );
    return;
  }

  logger.warn(
    [
      BANNER_RULE,
      "AIMO_AUTH_AZURE_ANON_ACCESS=true — AUTENTIKAATIO OHITETTU",
      `  Sovellus: ${appName}`,
      "",
      "  Kirjautumista ei vaadita. Jokainen kävijä saa User-roolin ja oman",
      "  selainkohtaisen identiteetin (aimo-anon-oid-eväste).",
      "",
      "  Yhä suojattuna: hallintakäyttöliittymä vastaa 404, Admin-roolia ei anneta",
      "  koskaan, ja raportointirajapinta pysyy API-avaimen takana.",
      "",
      "  EI TUOTANTOKÄYTTÖÖN — tilapäinen. Poista lippu kun kokeilu on ohi.",
      BANNER_RULE,
    ].join("\n"),
  );
}

/**
 * Kirjaa uuden anonyymin identiteetin luonnin, jotta lokista näkee myös
 * käynnistyksen jälkeen, että ympäristö on avoin. Lokiin viedään vain
 * tunnisteen alkuosa — koko pseudonyymi tunniste ei kuulu lokeihin.
 */
export function logAnonIdentityCreated(oid: string): void {
  logger.warn(
    `[auth] anonyymi testi-identiteetti luotu (${oid.slice(0, 8)}…): ` +
      "kirjautumista ei vaadita. EI TUOTANTOKÄYTTÖÖN.",
  );
}
