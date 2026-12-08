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
 * UIApp:n prosessitason muistivälimuisti saavutettavuusselosteelle.
 *
 * UIApp:lla EI ole tietokantayhteyttä: seloste haetaan ProcessingAppin
 * sisäisestä rajapinnasta (`GET /api/internal/config/saavutettavuusseloste`).
 * Sisältö ladataan muistiin boot-lämmityksessä ja päivitetään jaksoittaisella
 * taustahaulla (poll, oletus 6 h) VAIN jos seloste on oikeasti muuttunut; lisäksi
 * pääkäyttäjän tallennus päivittää välimuistin heti (`setAccessibilityStatementCache`).
 * Luvut tarjoillaan aina välimuistista ilman per-pyyntö-verkkokutsua.
 *
 * Vikasietoisuus (ei kovaa käynnistysriippuvuutta):
 *  - **single-flight**: rinnakkaiset lukijat jakavat saman käynnissä olevan haun.
 *  - **eksponentiaalinen backoff** (kattona 60 s): epäonnistuneen haun jälkeen
 *    luku palauttaa vanhentuneen/tyhjän arvon EIKÄ kutsu ProcessingAppia ennen
 *    kuin backoff-ikkuna umpeutuu → yksittäinen häiriö ei aiheuta ryntäystä.
 *  - **stale-while-error**: virhetilanteessa palautetaan viimeisin onnistunut
 *    arvo; jos sellaista ei ole (kylmä käynnistys häiriön aikana), palautetaan
 *    tyhjä seloste (käyttäytyy kuin mukauttamaton).
 */

import { processingAppFetch } from "~/api/fetchUtils";
import type { AccessibilityStatementData } from "~/context";
import { createRemoteConfigCache } from "./remoteConfigCache";

const ENDPOINT = "/api/internal/config/saavutettavuusseloste";
const LANGS = ["fi", "sv", "en"] as const;

/** Taustahaun (poll) väli onnistuneen latauksen jälkeen (6 h). */
const POLL_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Lyhyempi aikakatkaisu kuin oletus 30 s: seloste on epäkriittinen lisätieto. */
const FETCH_TIMEOUT_MS = 5_000;

function emptyStatement(): AccessibilityStatementData {
  return {};
}

async function fetchFromProcessingApp(): Promise<AccessibilityStatementData> {
  const res = await processingAppFetch(
    ENDPOINT,
    { method: "GET", headers: { Accept: "application/json" } },
    FETCH_TIMEOUT_MS,
    // Välimuisti (remoteConfigCache) hoitaa lokituksen → ei tuplalokia.
    false,
  );
  if (!res.ok) {
    throw new Error(`ProcessingApp vastasi statuksella ${res.status}`);
  }
  const json = (await res.json()) as Record<string, unknown>;
  const out: AccessibilityStatementData = {};
  for (const lang of LANGS) {
    const value = json[lang];
    if (typeof value === "string") out[lang] = value;
  }
  return out;
}

/** Vertailee kaksi selostetta kielikohtaisen sisällön tasolla. */
function statementEquals(a: AccessibilityStatementData, b: AccessibilityStatementData): boolean {
  return LANGS.every((lang) => a[lang] === b[lang]);
}

const cache = createRemoteConfigCache<AccessibilityStatementData>({
  key: "accessibilityStatement",
  label: "Saavutettavuusseloste",
  fetchFresh: fetchFromProcessingApp,
  equals: statementEquals,
  empty: emptyStatement,
  describe: (fresh, wasEmpty) => {
    const langs = LANGS.filter((lang) => (fresh[lang] ?? "").trim().length > 0);
    return (
      `Saavutettavuusseloste ${wasEmpty ? "ladattu" : "päivittyi"} ProcessingAppista ` +
      `(kielisisältö: ${langs.length > 0 ? langs.join(", ") : "ei sisältöä"}).`
    );
  },
  pollIntervalMs: POLL_INTERVAL_MS,
});

/**
 * Palauttaa saavutettavuusselosteen välimuistista. Lämmin välimuisti palautetaan
 * heti ilman verkkokutsua; tuoreudesta huolehtii poll ja pääkäyttäjän tallennus.
 * Palauttaa AINA jonkin arvon (ladattu tai tyhjä), eikä koskaan heitä — kutsuja
 * (juuriloader, hallintasivu) ei saa kaatua, vaikka ProcessingApp olisi
 * tavoittamattomissa.
 *
 * @param opts.forceRefresh Pakota uudelleenhaku ohittaen välimuisti ja backoff.
 */
export function getAccessibilityStatement(opts?: {
  forceRefresh?: boolean;
}): Promise<AccessibilityStatementData> {
  return cache.get(opts);
}

/**
 * Asettaa välimuistin sisällön suoraan (pääkäyttäjän tallennuksen palauttamalla
 * sisällöllä), jotta juuri tallennettu seloste näkyy heti ilman uutta hakua.
 */
export function setAccessibilityStatementCache(next: AccessibilityStatementData): void {
  cache.set(next);
}

/**
 * Käynnistää boot-latauksen ja jaksoittaisen pollin (`POLL_INTERVAL_MS`, oletus
 * 6 h). Reload-turvallinen: prosessitason (globalThis) välimuisti säilyy
 * Vite-reloadeissa, eikä reload laukaise uutta hakua. Ei blokkaa käynnistystä.
 */
export function startAccessibilityStatementWarmup(): void {
  cache.startWarmup();
}
