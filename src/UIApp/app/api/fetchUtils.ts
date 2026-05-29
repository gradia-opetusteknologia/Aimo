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

import { logger } from "@ostu/utils";
import i18next from "i18next";

/**
 * Selainpuolen `fetch`-apuri, joka lisää pyynnölle nykyisen käyttöliittymän
 * kielikoodin, ellei kutsuja ole jo asettanut `x-ostu-locale`-otsaketta.
 *
 * Kieltä luetaan ensisijaisesti i18next-instanssista ja toissijaisesti
 * `document.documentElement.lang`-arvosta. Jos kumpaakaan ei saada, oletus on `fi`.
 *
 * @param path Haettava suhteellinen tai absoluuttinen polku
 * @param options Vakio-`fetch`-asetukset
 * @returns Selainpuolen `fetch`-kutsu mahdollisesti täydennetyillä otsakkeilla
 */
export function clientFetch(path: string, options?: RequestInit) {
  let headers: Headers | undefined;
  if (typeof window !== "undefined") {
    const existing = options?.headers;
    headers = new Headers(existing as HeadersInit | undefined);
    let currentLang: string | null = null;
    try {
      if (typeof i18next?.language === "string" && i18next.language.trim().length > 0) {
        currentLang = i18next.language.trim();
      } else if (typeof document !== "undefined" && document.documentElement?.lang) {
        const docLang = document.documentElement.lang.trim();
        if (docLang) currentLang = docLang;
      }
    } catch {}
    if (!currentLang) {
      currentLang = "fi";
    }
    if (currentLang && !headers.has("x-ostu-locale")) {
      headers.set("x-ostu-locale", currentLang);
    }
  }
  return fetch(path, {
    ...options,
    headers: headers ?? options?.headers,
  });
}
/**
 * Palvelinpuolen apuri `ProcessingApp`-kutsuille.
 *
 * Funktio rakentaa täyden kohde-URL:n ympäristömuuttujasta `PROCESSING_APP_URL`,
 * lisää aikakatkaisun ja yhdistää mahdollisen kutsujan oman abort-signaalin
 * samaan pyyntöön. Se ei tulkitse HTTP-statusta, vaan palauttaa vastauksen
 * sellaisenaan kutsujan käsiteltäväksi.
 *
 * @param path ProcessingAppin reittipolku ilman base-URL:ää
 * @param options Vakio-`fetch`-asetukset
 * @param timeoutMs Aikakatkaisu millisekunteina; oletuksena 30 sekuntia
 * @returns `Response`-olio myös silloin, kun upstream palauttaa ei-OK-statuksen
 * @throws Heittää, jos `PROCESSING_APP_URL` puuttuu tai itse verkkokutsu epäonnistuu
 */
export async function processingAppFetch(
  path: string,
  options?: RequestInit,
  timeoutMs: number = 30000,
) {
  const baseUrl = process.env.PROCESSING_APP_URL;
  if (!baseUrl) {
    const message = "PROCESSING_APP_URL is not set";
    logger.error(message);
    throw new Error(message);
  }
  const timeoutController = new AbortController();
  const timeoutId = setTimeout(() => timeoutController.abort(), timeoutMs);
  try {
    let signal: AbortSignal = timeoutController.signal;
    if (options?.signal) {
      const combinedController = new AbortController();
      const abort = () => combinedController.abort();
      timeoutController.signal.addEventListener("abort", abort);
      options.signal.addEventListener("abort", abort);
      signal = combinedController.signal;
    }
    const fetchOptions: RequestInit = {
      ...options,
      signal,
    };
    const response = await fetch(`${baseUrl}${path}`, fetchOptions);
    clearTimeout(timeoutId);
    return response;
  } catch (error) {
    clearTimeout(timeoutId);
    const errorMessage = `processingAppFetch failed for ${baseUrl}${path}: ${error instanceof Error ? error.message : String(error)}`;
    logger.error(errorMessage, {
      path,
      baseUrl,
      timeoutMs,
    });
    throw error;
  }
}
