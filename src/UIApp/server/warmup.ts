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
 * Jaettu, reload-turvallinen taustalämmityksen ajastin.
 *
 * Useat prosessitason välimuistit (teema, saavutettavuusseloste, ...) tarvitsevat
 * saman kuvion: lataa kerran boottauksen jälkeen ja yritä uudelleen backoffilla
 * kunnes lataus onnistuu, ilman että käynnistys blokkaa tai prosessi kaatuu. Sen
 * sijaan että jokainen moduuli toistaa silmukan, ne kutsuvat `startWarmup`-apuria.
 * `nextDelayMs` saa palauttaa `null`, jolloin silmukka lopetetaan (esim.
 * onnistuneen kertalatauksen jälkeen — TTL-pollausta ei ole).
 *
 * Dev-erityispiirre: Vite "(ssr) program reload" evaluoi moduulit uudelleen,
 * mutta vanhan instanssin `setTimeout`-silmukat jäävät henkiin Bunin
 * tapahtumasilmukkaan. Siksi tila pidetään prosessitasolla (`globalThis`) ja
 * kullekin avaimelle annetaan "sukupolvi": uusi käynnistys mitätöi edellisen
 * silmukan (vanha lopettaa itsensä), joten reloadit eivät kerrytä rinnakkaisia
 * lämmityksiä. Tuotannossa reloadeja ei ole, joten kuvio on no-op-turvallinen.
 */

import { logger } from "@ostu/utils";

type WarmupState = { gen: number; timer?: ReturnType<typeof setTimeout> };

const warmupGlobal = globalThis as typeof globalThis & {
  __aimoWarmups?: Map<string, WarmupState>;
};

function getState(key: string): WarmupState {
  if (!warmupGlobal.__aimoWarmups) warmupGlobal.__aimoWarmups = new Map();
  let state = warmupGlobal.__aimoWarmups.get(key);
  if (!state) {
    state = { gen: 0 };
    warmupGlobal.__aimoWarmups.set(key, state);
  }
  return state;
}

export interface WarmupOptions {
  /** Yksilöivä avain (esim. "theme"); samalla avaimella ajetaan vain yksi silmukka. */
  key: string;
  /** Suorittaa yhden haun. Hoitaa oman lokituksensa; viimekätinen virhe lokitetaan tässä. */
  run: () => Promise<void>;
  /**
   * Palauttaa seuraavan ajon viiveen (ms), tai `null` jos silmukka lopetetaan
   * (esim. onnistuneen kertalatauksen jälkeen).
   */
  nextDelayMs: () => number | null;
  /**
   * Ensimmäisen ajon viive (ms). Oletuksena 0 (hae heti). Tällä voidaan välttää
   * turha haku, jos esim. prosessitason (globalThis) välimuisti on jo lämmin
   * dev-reloadin jälkeen → ajoita ensimmäinen poll vasta poll-välin päähän.
   */
  initialDelayMs?: () => number;
}

/**
 * Käynnistää (tai dev-reloadissa uudelleenkäynnistää) ei-blokkaavan
 * taustalämmityksen annetulle avaimelle: ensimmäinen ajo `initialDelayMs()`:n
 * (oletus 0) jälkeen ja sen jälkeen `nextDelayMs()`:n mukaan, kunnes se palauttaa
 * `null` (lopetus). Idempotentti per avain — aiempi silmukka mitätöidään, joten
 * kutsuja voi turvallisesti kutsua tätä useasti.
 */
export function startWarmup({ key, run, nextDelayMs, initialDelayMs }: WarmupOptions): void {
  const state = getState(key);
  if (state.timer) clearTimeout(state.timer);
  const myGen = ++state.gen;

  const schedule = (delayMs: number): void => {
    if (state.gen !== myGen) return;
    const timer = setTimeout(tick, Math.max(0, delayMs));
    // Älä pidä prosessia hengissä pelkän lämmityssilmukan takia.
    (timer as { unref?: () => void })?.unref?.();
    state.timer = timer;
  };

  const tick = async (): Promise<void> => {
    if (state.gen !== myGen) return;
    try {
      await run();
    } catch (e) {
      logger.warn(`Taustalämmitys "${key}" epäonnistui: ${(e as Error)?.message ?? e}`);
    }
    const next = nextDelayMs();
    if (next === null) {
      // Lopeta silmukka (esim. lataus onnistui — ei TTL-pollausta).
      state.timer = undefined;
      return;
    }
    schedule(next);
  };

  // Ensimmäinen ajo taustalla. Ei awaitata → ei blokkaa boottia.
  schedule(initialDelayMs ? initialDelayMs() : 0);
}
