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

/** Estää useita yhtäaikaisia uudelleenohjauksia kirjautumiseen (vältä silmukka). */
let redirectingToLogin = false;

/**
 * Ohjaa selaimen Azure Easy Auth -kirjautumiseen ylätason navigaationa, kun
 * istunto on vanhentunut (BFF-reitti palautti `401`). Top-level-navigaationa
 * selain seuraa Easy Authin jatko-ohjauksen Microsoftiin (toisin kuin
 * `fetch`-kontekstissa, jossa cross-origin-ohjaus estyy). `?post_login_redirect_uri`
 * palauttaa käyttäjän nykyiselle sivulle kirjautumisen jälkeen.
 */
export function redirectToLogin() {
  if (typeof window === "undefined" || redirectingToLogin) return;
  const { pathname, search, hash } = window.location;
  // Älä yritä ohjata uudelleen, jos olemme jo kirjautumispolulla.
  if (pathname.startsWith("/.auth")) return;
  redirectingToLogin = true;
  const target = `${pathname}${search}${hash}` || "/";
  window.location.assign(`/.auth/login/aad?post_login_redirect_uri=${encodeURIComponent(target)}`);
}

/**
 * Selainpuolen nykyinen UI-kielikoodi. Luetaan ensisijaisesti i18next-instanssista
 * ja toissijaisesti `document.documentElement.lang`-arvosta; oletus `fi`.
 */
function currentUiLocale(): string {
  try {
    if (typeof i18next?.language === "string" && i18next.language.trim().length > 0) {
      return i18next.language.trim();
    }
    if (typeof document !== "undefined" && document.documentElement?.lang) {
      const docLang = document.documentElement.lang.trim();
      if (docLang) return docLang;
    }
  } catch {}
  return "fi";
}

/** Server-funktion kutsuparametrit (TanStack `createServerFn`). */
export type ServerFnCallOpts = {
  data?: unknown;
  headers?: HeadersInit;
  signal?: AbortSignal;
};

/**
 * Kutsuu server-funktiota, joka palauttaa `Response`:n (TanStack merkitsee sen
 * `x-tss-raw`-otsakkeella, ja client saa sen sellaisenaan):
 *  - lisää nykyisen UI-kielen `x-ostu-locale`-otsakkeena,
 *  - ohjaa kirjautumaan, jos server-funktio palauttaa `401` (istunto vanheni).
 *
 * Paluuarvo on `Response`, joten kutsukohdat voivat käyttää tuttua
 * `res.ok` / `res.json()` / `res.blob()` -logiikkaa. Funktiotyyppi on tarkoituksella
 * väljä (`(opts: any) => Promise<unknown>`), jotta mikä tahansa server-fn kelpaa
 * ilman geneeristen tyyppien yhteensovittamista.
 */
export async function invokeServerFn(
  // biome-ignore lint/suspicious/noExplicitAny: server-fn:n opts-tyyppi vaihtelee fn:ittäin.
  fn: (opts: any) => Promise<unknown>,
  opts?: ServerFnCallOpts,
): Promise<Response> {
  const headers = new Headers(opts?.headers);
  if (typeof window !== "undefined" && !headers.has("x-ostu-locale")) {
    headers.set("x-ostu-locale", currentUiLocale());
  }
  const result = await fn({
    data: opts?.data,
    headers,
    signal: opts?.signal,
  });
  if (result instanceof Response && result.status === 401) {
    redirectToLogin();
  }
  return result as Response;
}
/** Lyhyt odotus (ms) ennen seuraavaa uudelleenyritystä. */
function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Kasvava mutta lyhyt viive yritysten välillä (yritys 1 → 150 ms, 2 → 400 ms). */
function retryDelayMs(attempt: number): number {
  return attempt === 1 ? 150 : 400;
}

/** Transientit upstream-statukset, jotka kannattaa yrittää uudelleen idempotenteille luvuille. */
const TRANSIENT_STATUSES: ReadonlySet<number> = new Set([502, 503, 504]);

/**
 * Palvelinpuolen apuri `ProcessingApp`-kutsuille.
 *
 * Funktio rakentaa täyden kohde-URL:n ympäristömuuttujasta `PROCESSING_APP_URL`,
 * lisää aikakatkaisun ja yhdistää mahdollisen kutsujan oman abort-signaalin
 * samaan pyyntöön. Se ei tulkitse HTTP-statusta, vaan palauttaa vastauksen
 * sellaisenaan kutsujan käsiteltäväksi.
 *
 * Idempotentit luvut (`GET`/`HEAD`) yritetään uudelleen enintään kaksi kertaa,
 * jos upstream vastaa transientilla statuksella (502/503/504) tai verkkokutsu
 * epäonnistuu ohimenevästi (esim. ProcessingAppin kylmäkäynnistys tai replikan
 * skaalaus). Mutaatioita (`POST`/`PUT`/`DELETE`) ei koskaan toisteta, eikä
 * aikakatkaisua tai kutsujan peruutusta (abort) toisteta — näin latenssi pysyy
 * rajattuna eikä sivuvaikutuksia tehdä kahdesti.
 *
 * @param path ProcessingAppin reittipolku ilman base-URL:ää
 * @param options Vakio-`fetch`-asetukset
 * @param timeoutMs Aikakatkaisu millisekunteina; oletuksena 30 sekuntia
 * @param logErrors Lokitetaanko transientit/lopulliset virheet tästä funktiosta.
 *   Aseta `false`, kun kutsuja (esim. välimuisti) hoitaa lokituksen itse — näin
 *   samasta epäonnistumisesta ei tule kahta lokiriviä.
 * @returns `Response`-olio myös silloin, kun upstream palauttaa ei-OK-statuksen
 * @throws Heittää, jos `PROCESSING_APP_URL` puuttuu tai itse verkkokutsu epäonnistuu
 */
export async function processingAppFetch(
  path: string,
  options?: RequestInit,
  timeoutMs: number = 30000,
  logErrors: boolean = true,
) {
  const baseUrl = process.env.PROCESSING_APP_URL;
  if (!baseUrl) {
    const message = "PROCESSING_APP_URL is not set";
    logger.error(message);
    throw new Error(message);
  }

  const method = (options?.method ?? "GET").toUpperCase();
  const idempotent = method === "GET" || method === "HEAD";
  const maxAttempts = idempotent ? 3 : 1;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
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
      // Liitä `x-internal-auth`-otsake, kun `INTERNAL_AUTH_SECRET` on asetettu. Kun se
      // puuttuu (paikallinen docker / kehitys), otsaketta ei lähetetä eikä ProcessingApp
      // vaadi sitä.
      const headers = new Headers(options?.headers as HeadersInit | undefined);
      const internalAuthSecret = process.env.INTERNAL_AUTH_SECRET?.trim();
      if (internalAuthSecret) headers.set("x-internal-auth", internalAuthSecret);
      const fetchOptions: RequestInit = {
        ...options,
        headers,
        signal,
      };
      const response = await fetch(`${baseUrl}${path}`, fetchOptions);
      clearTimeout(timeoutId);
      // Toista vain transientit upstream-statukset, ja vain jos yrityksiä on jäljellä.
      if (idempotent && TRANSIENT_STATUSES.has(response.status) && attempt < maxAttempts) {
        if (logErrors) {
          logger.warn(
            `processingAppFetch transientti ${response.status} (${baseUrl}${path}, yritys ${attempt}/${maxAttempts}) — yritetään uudelleen`,
          );
        }
        await delay(retryDelayMs(attempt));
        continue;
      }
      return response;
    } catch (error) {
      clearTimeout(timeoutId);
      lastError = error;
      // Älä toista, jos kutsuja perui pyynnön tai oma aikakatkaisu laukesi (AbortError).
      const callerAborted = options?.signal?.aborted === true;
      const isAbort = error instanceof Error && error.name === "AbortError";
      if (idempotent && attempt < maxAttempts && !callerAborted && !isAbort) {
        if (logErrors) {
          logger.warn(
            `processingAppFetch verkkovirhe (${baseUrl}${path}, yritys ${attempt}/${maxAttempts}): ${error instanceof Error ? error.message : String(error)} — yritetään uudelleen`,
          );
        }
        await delay(retryDelayMs(attempt));
        continue;
      }
      if (logErrors) {
        logger.error(
          `processingAppFetch failed for ${baseUrl}${path} (timeout ${timeoutMs} ms): ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      throw error;
    }
  }

  // Saavutetaan vain teoriassa: silmukka palauttaa tai heittää aina viimeisellä
  // yrityksellä. Varmuuden vuoksi heitä viimeisin virhe.
  throw lastError instanceof Error
    ? lastError
    : new Error(`processingAppFetch failed for ${baseUrl}${path}`);
}
