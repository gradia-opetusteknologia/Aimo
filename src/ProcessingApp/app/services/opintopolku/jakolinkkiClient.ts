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
 * Oma opintopolku -jakolinkin HTTP-asiakas. Hakee Koski-
 * jakolinkin JSON-resurssin palvelinpuolelta (ei selaimesta — CORS + henkilö-
 * tietojen suodatus tehdään ennen kuin data voi vuotaa selaimeen).
 *
 * Kehitysfikstuureita tuetaan, kun pyynnön linkki on muotoa
 * `fixture:<nimi>`: tällöin luetaan `<dir>/<nimi>.json` ilman verkkokutsua.
 * Hakemisto on oletuksena yksikkötestien fikstuurikansio (`test/fixtures/koski`),
 * ja sen voi yliajaa `OPINTOPOLKU_FIXTURE_DIR`-ympäristömuuttujalla. Fikstuurit
 * ovat sallittuja paikallisessa dev-ajossa (`NODE_ENV !== "production"`) tai kun
 * ajonaikainen ympäristömuuttuja `HELPER_SHOW_OPINTOPOLKU_FIXTURES=true`.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { TuontiVirheluokka } from "@ostu/models";
import { logger } from "@ostu/utils";
import { KoskiOppija } from "./koskiSchema";

/** Tuonnin virhe, joka kantaa käyttöliittymälle näytettävän virheluokan. */
export class OpintopolkuTuontiError extends Error {
  readonly virheluokka: TuontiVirheluokka;
  constructor(virheluokka: TuontiVirheluokka, message: string) {
    super(message);
    this.name = "OpintopolkuTuontiError";
    this.virheluokka = virheluokka;
  }
}

const DEFAULT_TIMEOUT_MS = 15000;
const FIXTURE_PREFIX = "fixture:";
const VIRHE_PREFIX = "virhe:";

/**
 * Ovatko kehitysfikstuurit käytössä? Sallittu paikallisessa dev-ajossa
 * (`NODE_ENV !== "production"`) TAI kun AJONAIKAINEN ympäristömuuttuja
 * `HELPER_SHOW_OPINTOPOLKU_FIXTURES=true` (deployatut dev/test-ympäristöt, joissa
 * `NODE_ENV=production`; asetetaan Container App -ympäristömuuttujana, ks. bicep).
 * Oikeassa tuotannossa lippu on pois → fixture-syöte hylätään ja vain aidot,
 * validoidut jakolinkit hyväksytään.
 */
function fikstuuritKaytossa(): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  return process.env.HELPER_SHOW_OPINTOPOLKU_FIXTURES === "true";
}

/** Onko syöte fixture-viittaus (`fixture:<nimi>`) ja ovatko fikstuurit sallittuja? */
export function onFixtureViittaus(input: string): boolean {
  return fikstuuritKaytossa() && input.trim().startsWith(FIXTURE_PREFIX);
}

/**
 * Dev-only: onko syöte virhetilanteen emulointi (`virhe:<luokka>`)? Sallittu
 * samoin ehdoin kuin fikstuurit. Virheen emulointiin ei tarvita fikstuuria,
 * koska virhe perustuu luokitukseen — ei dataan (vrt. `vanhentunut`, joka
 * johdetaan aineiston `voimassaAsti`-kentästä).
 */
export function onVirheEmulointi(input: string): boolean {
  return fikstuuritKaytossa() && input.trim().startsWith(VIRHE_PREFIX);
}

/**
 * Dev-only: emuloi tuontivirheen ilman fikstuuria tai verkkokutsua heittämällä
 * pyydetyn virheluokan {@link OpintopolkuTuontiError}-virheenä. Näin koko
 * virheputki (luokitus → HTTP-status → lokalisoitu UI-viesti) on testattavissa
 * suoraan käyttöliittymästä. Tuntematon luokka kohdellaan `"tuntematon"`:na.
 */
export function emuloiVirhe(input: string): never {
  const raw = input.trim().slice(VIRHE_PREFIX.length);
  const parsed = TuontiVirheluokka.safeParse(raw);
  const luokka: TuontiVirheluokka = parsed.success ? parsed.data : "tuntematon";
  throw new OpintopolkuTuontiError(luokka, `Emuloitu virhetilanne: ${luokka}`);
}

/**
 * Lukee kehitysmoodin fixture-aineiston `OPINTOPOLKU_FIXTURE_DIR`-hakemistosta
 * ja validoi sen `KoskiOppija`-skeemalla. Sallii vain yksinkertaisen
 * tiedostonimen (ei polkuerottimia) path traversal -suojaksi.
 */
export async function lataaFixtureOppija(input: string): Promise<KoskiOppija> {
  // Kehitysmoodin oletus: yksikkötestien synteettiset fikstuurit
  // (`ProcessingApp/test/fixtures/koski/`). Voi yliajaa OPINTOPOLKU_FIXTURE_DIR
  // -ympäristömuuttujalla. Tuotannossa tähän ei päädytä (onFixtureViittaus
  // palauttaa false), joten oletuspolku on dev-only.
  const dir =
    process.env.OPINTOPOLKU_FIXTURE_DIR ?? path.join(process.cwd(), "test", "fixtures", "koski");
  const name = input.trim().slice(FIXTURE_PREFIX.length);
  if (!name || /[\\/]/.test(name) || name.includes("..")) {
    throw new OpintopolkuTuontiError("validointi", "Virheellinen fixture-nimi");
  }
  let raw: string;
  try {
    raw = await readFile(path.join(dir, `${name}.json`), "utf-8");
  } catch {
    throw new OpintopolkuTuontiError("verkko", `Fixturea ei löytynyt: ${name}`);
  }
  return jasennaJaValidoi(raw);
}

/** JSON-jäsennys + skeeman validointi yhteisenä apurina. */
export function jasennaJaValidoi(raw: string): KoskiOppija {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new OpintopolkuTuontiError("ei_json", "Vastaus ei ollut kelvollista JSONia");
  }
  const parsed = KoskiOppija.safeParse(json);
  if (!parsed.success) {
    // Skeemavirheen yksityiskohta logitetaan vain palvelimelle; selaimelle
    // välitetään geneerinen viesti (ei vuodeta rakennetta).
    logger.warn("opintopolku: Koski-vastaus ei vastannut odotettua skeemaa", {
      issue: parsed.error.issues[0]?.message,
      path: parsed.error.issues[0]?.path?.join("."),
    });
    throw new OpintopolkuTuontiError("skeema", "Koski-vastaus ei vastannut odotettua rakennetta");
  }
  return parsed.data;
}

/**
 * Luokittelee Koskin `/koski/api/opinnot/:secret`-vastauksen HTTP-statuksen
 * käyttöliittymälle näytettäväksi virheluokaksi.
 *
 * Koski palauttaa **404**:n, kun jakolinkki on vanhentunut, poistettu tai
 * tuntematon: `SuoritusjakoRepository.get` suodattaa `voimassaAsti >= now` ja
 * palauttaa muuten `KoskiErrorCategory.notFound()` (404). Vanhentunutta linkkiä
 * ei siis koskaan saada 200-vastauksena menneellä `voimassaAsti`-arvolla, vaan
 * 404:nä → käyttäjää ohjataan luomaan uusi linkki ("vanhentunut") eikä
 * yrittämään myöhemmin uudelleen. (Lähde: Opetushallitus/koski
 * `SuoritusjakoApiServlet.get("/:secret")` → `SuoritusjakoRepository.get`.)
 * Koskissa ei ole 410-luokkaa, mutta se kohdellaan varmuuden vuoksi samoin.
 */
function luokitteleHttpVirhe(status: number): { virheluokka: TuontiVirheluokka; viesti: string } {
  if (status === 404 || status === 410) {
    return { virheluokka: "vanhentunut", viesti: "Jakolinkkiä ei löytynyt tai se on vanhentunut" };
  }
  if (status === 400) {
    return { virheluokka: "validointi", viesti: "Palvelu hylkäsi jakolinkin epäkelpona" };
  }
  // 5xx / 429 / 401 / 403 / …: ohimenevä tai palvelinpään ongelma → "yritä myöhemmin".
  return { virheluokka: "http", viesti: `Palvelu palautti virheen (HTTP ${status})` };
}

/**
 * Hakee ja jäsentää jakolinkin JSON-resurssin normalisoidusta `apiUrl`:sta.
 * Heittää {@link OpintopolkuTuontiError}-virheen vikaluokalla, eikä koskaan
 * vuoda alustan vastausta tai pino-jälkeä eteenpäin.
 */
export async function haeOppija(
  apiUrl: string,
  opts?: { timeoutMs?: number; signal?: AbortSignal },
): Promise<KoskiOppija> {
  const timeoutMs = opts?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  if (opts?.signal) {
    opts.signal.addEventListener("abort", () => controller.abort(), { once: true });
  }

  let res: Response;
  try {
    res = await fetch(apiUrl, {
      headers: { Accept: "application/json", "Caller-Id": "aimo" },
      signal: controller.signal,
    });
  } catch (err) {
    const aborted = (err as Error)?.name === "AbortError";
    logger.error("opintopolku: jakolinkin haku epäonnistui (verkko)", {
      aborted,
      message: (err as Error)?.message,
    });
    throw new OpintopolkuTuontiError("verkko", aborted ? "Pyyntö aikakatkaistiin" : "Verkkovirhe");
  } finally {
    clearTimeout(timeoutId);
  }

  if (!res.ok) {
    const { virheluokka, viesti } = luokitteleHttpVirhe(res.status);
    logger.error("opintopolku: jakolinkin haku palautti virhekoodin", {
      status: res.status,
      virheluokka,
    });
    throw new OpintopolkuTuontiError(virheluokka, viesti);
  }

  const text = await res.text().catch(() => "");
  return jasennaJaValidoi(text);
}
