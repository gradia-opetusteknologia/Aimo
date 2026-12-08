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
 * Palvelinpuolen muokkausmitätöinti. Kun opiskelija muokkaa Oma
 * opintopolusta tuotua kenttää, kentän `lahde` palautuu arvoon `"kayttaja"`
 * eikä sitä enää merkitä raportille *"Lähde: Oma opintopolku"*.
 *
 * Mitätöinti tehdään palvelinpuolen tarkistuspisteessä (`tarkistaOpiskelija`)
 * vertaamalla profiilin nykyarvoja tuontihetkellä talletettuun `tuotuArvo`-
 * arvoon. Tämä ei vaadi erillistä istuntotaulua.
 */

import type { Kenttametatiedot } from "@ostu/models";

/**
 * Lukee arvon `a.b[0].c`-muotoisesta polusta. Palauttaa `undefined`, jos polkua
 * ei voi seurata loppuun (esim. rivi on poistettu).
 */
export function getByPath(obj: unknown, path: string): unknown {
  const parts = path
    .replace(/\[(\d+)\]/g, ".$1")
    .split(".")
    .filter(Boolean);
  let cur: unknown = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

/** Löyhä arvovertailu (primitiivit). Tuetut kentät ovat merkkijonoja/numeroita/booleaneja. */
function samaArvo(a: unknown, b: unknown): boolean {
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  return String(a) === String(b);
}

/**
 * Päivittää kenttämetatiedot vertaamalla profiilin nykyarvoja tallennettuun
 * `tuotuArvo`-arvoon. Muokatut `"opintopolku"`-kentät merkitään
 * `"kayttaja"`-lähteisiksi. Muut merkinnät säilyvät ennallaan.
 */
export function mitatoiMuokatutKentat(
  profiili: unknown,
  meta: Kenttametatiedot,
  nyt: Date = new Date(),
): Kenttametatiedot {
  const nytIso = nyt.toISOString();
  const updated: Kenttametatiedot = {};
  for (const [path, tieto] of Object.entries(meta)) {
    if (tieto.lahde !== "opintopolku") {
      updated[path] = tieto;
      continue;
    }
    const current = getByPath(profiili, path);
    updated[path] = samaArvo(current, tieto.tuotuArvo)
      ? tieto
      : { lahde: "kayttaja", paivitetty_at: nytIso };
  }
  return updated;
}
