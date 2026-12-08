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
 * ePerusteet-julkisten verkkosivujen (ihmisluettava HTML) base-URL:t, joita
 * tutkinnon hallinta-UI käyttää "Avaa ePerusteissa" -linkeissä. Eri kuin
 * koneluettavat rajapinnat (`EPERUSTEET_API_URL` / `EPERUSTEET_TOTSU_API_URL`,
 * ProcessingApp).
 *
 * Arvo on **ajonaikainen** (Container Appin ympäristömuuttuja) ja valinnainen:
 * - palvelin (SSR + server fns): `process.env.EPERUSTEET_WEB_URL` /
 *   `process.env.EPERUSTEET_TOTSU_WEB_URL`
 * - selain: SSR:n injektoima `window.__AIMO_EPERUSTEET_WEB_URL__` /
 *   `window.__AIMO_EPERUSTEET_TOTSU_WEB_URL__` (ks. `app/routes/__root.tsx`)
 *
 * Jos arvoa ei ole määritelty, käytetään julkisen tuotannon oletusta. Nämä
 * eivät käytännössä muutu, joten ympäristömuuttujaa ei tarvitse asettaa.
 */

/** Perusteen (ePerusteet) julkisen katselusivun oletus-base-URL. */
const DEFAULT_EPERUSTEET_WEB_URL = "https://eperusteet.opintopolku.fi";
/** TOTSU-toteutussuunnitelman (ePerusteet-AMOSAA) julkisen katselusivun oletus-base-URL. */
const DEFAULT_EPERUSTEET_TOTSU_WEB_URL = "https://eperusteet.opintopolku.fi";

/**
 * Koneluettavien rajapintojen (API) oletus-base-URL:t. Samat oletukset kuin
 * ProcessingAppin `eperusteetHakuService.ts`:ssä. Näytetään hallinta-UI:n
 * lukutilassa (ihmiselle näkyvä rajapintaosoite + linkki raakadataan).
 */
const DEFAULT_EPERUSTEET_API_URL = "https://virkailija.opintopolku.fi/eperusteet-service";
const DEFAULT_EPERUSTEET_TOTSU_API_URL =
  "https://virkailija.opintopolku.fi/eperusteet-amosaa-service";

declare global {
  interface Window {
    __AIMO_EPERUSTEET_WEB_URL__?: string;
    __AIMO_EPERUSTEET_TOTSU_WEB_URL__?: string;
    __AIMO_EPERUSTEET_API_URL__?: string;
    __AIMO_EPERUSTEET_TOTSU_API_URL__?: string;
  }
}

/** Poista mahdollinen päättävä kauttaviiva, jotta polkujen liittäminen on siistiä. */
function trimTrailingSlash(url: string): string {
  return url.replace(/\/$/, "");
}

/**
 * Perusteen (ePerusteet) julkisen verkkosivun base-URL. Lukee ajonaikaisen
 * arvon (env/window) tai palauttaa oletuksen.
 */
export function getEperusteetWebUrl(): string {
  if (typeof window !== "undefined") {
    const v = window.__AIMO_EPERUSTEET_WEB_URL__;
    return trimTrailingSlash(
      typeof v === "string" && v.trim() ? v.trim() : DEFAULT_EPERUSTEET_WEB_URL,
    );
  }
  if (typeof process !== "undefined") {
    const v = process.env.EPERUSTEET_WEB_URL;
    if (typeof v === "string" && v.trim()) return trimTrailingSlash(v.trim());
  }
  return DEFAULT_EPERUSTEET_WEB_URL;
}

/**
 * TOTSU-toteutussuunnitelman (ePerusteet-AMOSAA) julkisen verkkosivun base-URL.
 * Lukee ajonaikaisen arvon (env/window) tai palauttaa oletuksen.
 */
export function getTotsuWebUrl(): string {
  if (typeof window !== "undefined") {
    const v = window.__AIMO_EPERUSTEET_TOTSU_WEB_URL__;
    return trimTrailingSlash(
      typeof v === "string" && v.trim() ? v.trim() : DEFAULT_EPERUSTEET_TOTSU_WEB_URL,
    );
  }
  if (typeof process !== "undefined") {
    const v = process.env.EPERUSTEET_TOTSU_WEB_URL;
    if (typeof v === "string" && v.trim()) return trimTrailingSlash(v.trim());
  }
  return DEFAULT_EPERUSTEET_TOTSU_WEB_URL;
}

/**
 * Perusteen (ePerusteet) koneluettavan rajapinnan base-URL. Lukee ajonaikaisen
 * arvon (env/window) tai palauttaa oletuksen.
 */
export function getEperusteetApiUrl(): string {
  if (typeof window !== "undefined") {
    const v = window.__AIMO_EPERUSTEET_API_URL__;
    return trimTrailingSlash(
      typeof v === "string" && v.trim() ? v.trim() : DEFAULT_EPERUSTEET_API_URL,
    );
  }
  if (typeof process !== "undefined") {
    const v = process.env.EPERUSTEET_API_URL;
    if (typeof v === "string" && v.trim()) return trimTrailingSlash(v.trim());
  }
  return DEFAULT_EPERUSTEET_API_URL;
}

/**
 * TOTSU-toteutussuunnitelman (ePerusteet-AMOSAA) koneluettavan rajapinnan
 * base-URL. Lukee ajonaikaisen arvon (env/window) tai palauttaa oletuksen.
 */
export function getTotsuApiUrl(): string {
  if (typeof window !== "undefined") {
    const v = window.__AIMO_EPERUSTEET_TOTSU_API_URL__;
    return trimTrailingSlash(
      typeof v === "string" && v.trim() ? v.trim() : DEFAULT_EPERUSTEET_TOTSU_API_URL,
    );
  }
  if (typeof process !== "undefined") {
    const v = process.env.EPERUSTEET_TOTSU_API_URL;
    if (typeof v === "string" && v.trim()) return trimTrailingSlash(v.trim());
  }
  return DEFAULT_EPERUSTEET_TOTSU_API_URL;
}

// -----------------------------------------------------------------------------
// Valmiit URL:t yksittäiselle perusteelle / TOTSU:lle (web + API).
// -----------------------------------------------------------------------------

function normalizeKieli(lang: string): "fi" | "sv" | "en" {
  return lang === "sv" || lang === "en" ? lang : "fi";
}

/** Perusteen ihmisluettava ePerusteet-verkkosivu. */
export function eperusteetWebPerusteUrl(perusteId: string, lang: string): string {
  return `${getEperusteetWebUrl()}/#/${normalizeKieli(lang)}/ammatillinen/${perusteId}/tiedot`;
}

/** Perusteen koneluettava ePerusteet-rajapinta (raakadata). */
export function eperusteetApiPerusteUrl(perusteId: string): string {
  return `${getEperusteetApiUrl()}/api/external/peruste/${perusteId}`;
}

/** TOTSU-toteutussuunnitelman ihmisluettava ePerusteet-AMOSAA-verkkosivu. */
export function eperusteetWebTotsuUrl(totsuId: string, lang: string): string {
  return `${getTotsuWebUrl()}/#/${normalizeKieli(lang)}/toteutussuunnitelma/${totsuId}/ammatillinen`;
}

/** TOTSU-toteutussuunnitelman koneluettava ePerusteet-AMOSAA-rajapinta (raakadata). */
export function eperusteetApiTotsuUrl(totsuId: string): string {
  return `${getTotsuApiUrl()}/api/external/opetussuunnitelma/${totsuId}`;
}
