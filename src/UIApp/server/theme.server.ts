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
 * UIApp:n prosessitason muistivälimuisti teemoitukselle (värit + logot).
 *
 * UIApp:lla EI ole tietokantayhteyttä: teema haetaan ProcessingAppin sisäisestä
 * rajapinnasta (`GET /api/internal/config/teema`) ja muunnetaan ajonaikaiseen
 * `CustomThemeConfig`-muotoon, jossa logot ovat data-URI-merkkijonoja. Tulos
 * ladataan muistiin boot-lämmityksessä ja päivitetään jaksoittaisella
 * taustahaulla (poll, oletus 6 h) VAIN jos teema on oikeasti muuttunut; lisäksi
 * pääkäyttäjän tallennus päivittää välimuistin heti (`setThemeCache`). Luvut
 * tarjoillaan aina välimuistista ilman per-pyyntö-verkkokutsua.
 *
 * Vikasietoisuus: single-flight ja eksponentiaalinen backoff (kattona 60 s).
 * Virhe ei tyhjennä välimuistia (stale-while-error); kylmässä käynnistyksessä
 * häiriön aikana palautetaan tyhjä teema (sisäänrakennetut oletukset), joten
 * UIApp ei koskaan kaadu vaikka ProcessingApp olisi tavoittamattomissa.
 */

import type { Teema, TeemaAsset } from "@ostu/models";
import { Teema as TeemaSchema } from "@ostu/models";
import { processingAppFetch } from "~/api/fetchUtils";
import type { CustomThemeConfig } from "~/context";
import { createRemoteConfigCache } from "./remoteConfigCache";

const ENDPOINT = "/api/internal/config/teema";

/** Taustahaun (poll) väli onnistuneen latauksen jälkeen (6 h). */
const POLL_INTERVAL_MS = 6 * 60 * 60 * 1000;
/** Lyhyempi aikakatkaisu kuin oletus 30 s: teema on epäkriittinen lisätieto. */
const FETCH_TIMEOUT_MS = 5_000;

function emptyTheme(): CustomThemeConfig {
  return {};
}

function assetToDataUri(asset: TeemaAsset | null): string | undefined {
  if (!asset?.mime || !asset.dataBase64) return undefined;
  return `data:${asset.mime};base64,${asset.dataBase64}`;
}

/**
 * Muuntaa ProcessingAppin `Teema`-rakenteen ajonaikaiseksi
 * `CustomThemeConfig`-objektiksi: värit kopioidaan (null → puuttuu) ja logot
 * muunnetaan data-URI-merkkijonoiksi. `topBarBackgroundColor` periytyy
 * `primaryColor`-arvosta jos sitä ei ole erikseen asetettu (sama käytös kuin
 * aiemmassa tiedostopohjaisessa teemassa).
 */
export function teemaToThemeConfig(teema: Teema): CustomThemeConfig {
  const result: CustomThemeConfig = {};
  if (teema.colors.primaryColor) result.primaryColor = teema.colors.primaryColor;
  if (teema.colors.topBarBackgroundColor) {
    result.topBarBackgroundColor = teema.colors.topBarBackgroundColor;
  }
  if (!result.topBarBackgroundColor && result.primaryColor) {
    result.topBarBackgroundColor = result.primaryColor;
  }
  if (teema.colors.topBarTextColor) result.topBarTextColor = teema.colors.topBarTextColor;
  if (teema.colors.pageBackground) result.pageBackground = teema.colors.pageBackground;

  const topbar = assetToDataUri(teema.logo.topbar);
  const report = assetToDataUri(teema.logo.report);
  const favicon = assetToDataUri(teema.logo.favicon);
  if (topbar || report || favicon) {
    result.logo = {};
    if (topbar) result.logo.topbar = topbar;
    if (report) result.logo.report = report;
    if (favicon) result.logo.favicon = favicon;
  }
  return result;
}

function hasOverrides(themeConfig: CustomThemeConfig): boolean {
  return Boolean(
    themeConfig.primaryColor ||
      themeConfig.topBarBackgroundColor ||
      themeConfig.topBarTextColor ||
      themeConfig.pageBackground ||
      themeConfig.logo?.topbar ||
      themeConfig.logo?.report ||
      themeConfig.logo?.favicon,
  );
}

async function fetchFromProcessingApp(): Promise<CustomThemeConfig> {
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
  const json = await res.json();
  const parsed = TeemaSchema.safeParse(json);
  if (!parsed.success) {
    throw new Error("ProcessingAppin teemavastaus ei vastaa odotettua muotoa");
  }
  return teemaToThemeConfig(parsed.data);
}

/** Vertailee kaksi teemakonfiguraatiota arvojen tasolla (logot ovat data-URI-merkkijonoja). */
function themeConfigEquals(a: CustomThemeConfig, b: CustomThemeConfig): boolean {
  return (
    a.primaryColor === b.primaryColor &&
    a.topBarBackgroundColor === b.topBarBackgroundColor &&
    a.topBarTextColor === b.topBarTextColor &&
    a.pageBackground === b.pageBackground &&
    a.logo?.topbar === b.logo?.topbar &&
    a.logo?.report === b.logo?.report &&
    a.logo?.favicon === b.logo?.favicon
  );
}

const cache = createRemoteConfigCache<CustomThemeConfig>({
  key: "theme",
  label: "Teema",
  fetchFresh: fetchFromProcessingApp,
  equals: themeConfigEquals,
  empty: emptyTheme,
  describe: (fresh, wasEmpty) =>
    `Teema ${wasEmpty ? "ladattu" : "päivittyi"} ProcessingAppista ` +
    `(${hasOverrides(fresh) ? "mukautukset käytössä" : "ei mukautuksia, sisäänrakennetut oletukset"}).`,
  pollIntervalMs: POLL_INTERVAL_MS,
});

/**
 * Palauttaa teeman (`CustomThemeConfig`, logot data-URI:na) välimuistista. Lämmin
 * välimuisti palautetaan heti ilman verkkokutsua; tuoreudesta huolehtii poll ja
 * pääkäyttäjän tallennus. Palauttaa AINA jonkin arvon (ladattu tai tyhjä), eikä
 * koskaan heitä — kutsuja (juuriloader, PDF-renderöinti) ei saa kaatua, vaikka
 * ProcessingApp olisi tavoittamattomissa.
 *
 * @param opts.forceRefresh Pakota uudelleenhaku ohittaen välimuisti ja backoff.
 */
export function getTheme(opts?: { forceRefresh?: boolean }): Promise<CustomThemeConfig> {
  return cache.get(opts);
}

/**
 * Asettaa välimuistin sisällön suoraan (pääkäyttäjän tallennuksen palauttamalla
 * teemalla), jotta juuri tallennettu teema näkyy heti ilman uutta hakua.
 */
export function setThemeCache(next: Teema): void {
  cache.set(teemaToThemeConfig(next));
}

/**
 * Käynnistää boot-latauksen ja jaksoittaisen pollin (`POLL_INTERVAL_MS`, oletus
 * 6 h). Reload-turvallinen: prosessitason (globalThis) välimuisti säilyy
 * Vite-reloadeissa, eikä reload laukaise uutta hakua. Ei blokkaa käynnistystä.
 */
export function startThemeWarmup(): void {
  cache.startWarmup();
}
