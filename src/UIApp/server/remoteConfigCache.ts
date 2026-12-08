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
 * Jaettu prosessitason välimuisti ProcessingAppin epäkriittiselle
 * konfiguraatiolle (teema, saavutettavuusseloste, ...). UIApp:lla ei ole
 * tietokantayhteyttä, joten arvo haetaan ProcessingAppin sisäisestä rajapinnasta
 * ja pidetään muistissa.
 *
 * Toimintamalli (sama kaikille):
 *  - **Lataa kerran** boottauksessa ja **pollaa** harvakseltaan (oletus 6 h).
 *  - **Päivittää välimuistin VAIN jos arvo on oikeasti muuttunut** (`equals`):
 *    identtinen vastaus ei muuta välimuistia eikä lokita.
 *  - **Pääkäyttäjän tallennus** päivittää välimuistin heti (`set`).
 *  - **Luvut tarjoillaan välimuistista** ilman per-pyyntö-verkkokutsua.
 *  - **Single-flight** ja **eksponentiaalinen backoff** kylmän haun häiriöissä;
 *    virhe ei tyhjennä välimuistia (stale-while-error).
 *
 * Dev-erityispiirre: tila pidetään `globalThis`:ssä, joten Vite "(ssr) program
 * reload" EI nollaa välimuistia eikä laukaise uutta hakua. Lämmin välimuisti
 * tarjoillaan heti ja seuraava poll ajoitetaan vasta poll-välin päähän
 * edellisestä onnistuneesta hausta. Tuotannossa reloadeja ei ole.
 */

import { logger } from "@ostu/utils";
import { startWarmup } from "./warmup";

/**
 * Montako peräkkäistä epäonnistunutta hakua sallitaan ennen kuin häiriö lokitetaan.
 * Estää boottauksen aikaisen ProcessingAppin kylmäkäynnistyksen turhan loki-
 * spämmäyksen: ensimmäiset (oletus 4) ohimenevää epäonnistumista vaietaan.
 */
const FAILURE_LOG_THRESHOLD = 5;

export interface RemoteConfigCacheOptions<T> {
  /** Yksilöivä avain (globalThis-tila + warmup-silmukka), esim. "theme". */
  key: string;
  /** Inhimillinen nimi virhelokeihin, esim. "Teema". */
  label: string;
  /** Hakee tuoreen arvon ProcessingAppista; heittää virheen epäonnistuessa. */
  fetchFresh: () => Promise<T>;
  /** Tosi jos arvot ovat sisällöltään samat (tällöin ei cache-päivitystä/lokia). */
  equals: (a: T, b: T) => boolean;
  /** Tyhjä oletusarvo, kun mitään ei ole vielä ladattu. */
  empty: () => T;
  /** Lokiviesti onnistuneesta latauksesta/päivityksestä (vain kun arvo muuttui). */
  describe: (value: T, wasEmpty: boolean) => string;
  /** Poll-väli onnistuneen latauksen jälkeen (ms). */
  pollIntervalMs: number;
  backoffBaseMs?: number;
  backoffFactor?: number;
  backoffCapMs?: number;
}

export interface RemoteConfigCache<T> {
  /** Palauttaa arvon välimuistista (lämmin → ei hakua; kylmä → kertahaku). */
  get(opts?: { forceRefresh?: boolean }): Promise<T>;
  /** Asettaa välimuistin sisällön suoraan (pääkäyttäjän tallennus). */
  set(value: T): void;
  /** Käynnistää boot-latauksen + jaksoittaisen pollin (reload-turvallinen). */
  startWarmup(): void;
}

interface CacheState<T> {
  data: T | null;
  inFlight: Promise<T | null> | null;
  failureCount: number;
  nextRetryAt: number;
  lastSuccessAt: number;
}

const registry = globalThis as typeof globalThis & {
  __aimoConfigCaches?: Map<string, CacheState<unknown>>;
};

function getState<T>(key: string): CacheState<T> {
  if (!registry.__aimoConfigCaches) registry.__aimoConfigCaches = new Map();
  let state = registry.__aimoConfigCaches.get(key) as CacheState<T> | undefined;
  if (!state) {
    state = { data: null, inFlight: null, failureCount: 0, nextRetryAt: 0, lastSuccessAt: 0 };
    registry.__aimoConfigCaches.set(key, state as CacheState<unknown>);
  }
  return state;
}

export function createRemoteConfigCache<T>(
  opts: RemoteConfigCacheOptions<T>,
): RemoteConfigCache<T> {
  const baseMs = opts.backoffBaseMs ?? 1_000;
  const factor = opts.backoffFactor ?? 2;
  const capMs = opts.backoffCapMs ?? 60_000;
  const state = getState<T>(opts.key);

  function fetchIntoCache(): Promise<T | null> {
    if (state.inFlight) return state.inFlight;
    state.inFlight = (async () => {
      try {
        const fresh = await opts.fetchFresh();
        state.failureCount = 0;
        state.nextRetryAt = 0;
        state.lastSuccessAt = Date.now();
        const changed = state.data === null || !opts.equals(state.data, fresh);
        if (changed) {
          const wasEmpty = state.data === null;
          state.data = fresh;
          logger.info(opts.describe(fresh, wasEmpty));
        }
        return state.data;
      } catch (e) {
        state.failureCount += 1;
        const delay = Math.min(baseMs * factor ** (state.failureCount - 1), capMs);
        state.nextRetryAt = Date.now() + delay;
        // Vaienna ohimenevät alkuvaiheen häiriöt (esim. ProcessingAppin kylmä-
        // käynnistys boottauksessa): lokita vasta, kun epäonnistumisia on kertynyt
        // tarpeeksi monta peräkkäin, ettei kyse ole hetkellisestä katkoksesta.
        if (state.failureCount >= FAILURE_LOG_THRESHOLD) {
          logger.warn(
            `${opts.label}: haku ProcessingAppista epäonnistui ` +
              `(yritys ${state.failureCount}, uudelleenyritys ~${Math.round(delay / 1000)} s päästä): ` +
              `${(e as Error)?.message ?? e}`,
          );
        }
        // stale-while-error: säilytä viimeisin arvo (tai null).
        return state.data;
      } finally {
        state.inFlight = null;
      }
    })();
    return state.inFlight;
  }

  async function get(o?: { forceRefresh?: boolean }): Promise<T> {
    const forceRefresh = o?.forceRefresh === true;

    // Ladattu välimuistiin → palauta heti ilman hakua.
    if (!forceRefresh && state.data !== null) return state.data;

    // Käynnissä oleva haku → jaa se (single-flight).
    if (state.inFlight) {
      const shared = await state.inFlight;
      return shared ?? state.data ?? opts.empty();
    }

    // Backoff-ikkuna kylmän käynnistyksen häiriössä → palauta tyhjä hakematta.
    if (!forceRefresh && Date.now() < state.nextRetryAt) {
      return state.data ?? opts.empty();
    }

    const result = await fetchIntoCache();
    return result ?? state.data ?? opts.empty();
  }

  function set(value: T): void {
    state.data = value;
    state.failureCount = 0;
    state.nextRetryAt = 0;
    state.lastSuccessAt = Date.now();
  }

  function startWarmupLoop(): void {
    startWarmup({
      key: opts.key,
      // Hae suoraan (ei get-välimuistipolkua), jotta poll todella hakee tuoreen
      // arvon myös silloin kun välimuisti on jo ladattu.
      run: async () => {
        await fetchIntoCache();
      },
      // Ensimmäinen ajo: jatka backoffia jos kesken; jos välimuisti on jo lämmin
      // (esim. dev-reload), ajoita seuraava poll vasta poll-välin päähän
      // edellisestä onnistuneesta hausta; muuten (kylmä käynnistys) hae heti.
      initialDelayMs: () => {
        const now = Date.now();
        if (state.failureCount > 0 && state.nextRetryAt > now) return state.nextRetryAt - now;
        if (state.data !== null && state.lastSuccessAt > 0) {
          return Math.max(0, state.lastSuccessAt + opts.pollIntervalMs - now);
        }
        return 0;
      },
      nextDelayMs: () => {
        const now = Date.now();
        return state.failureCount > 0 && state.nextRetryAt > now
          ? state.nextRetryAt - now
          : opts.pollIntervalMs;
      },
    });
  }

  return { get, set, startWarmup: startWarmupLoop };
}
