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
 * Oma opintopolku -tuonnin yhdistäminen esitietolomakkeen tilaan.
 *
 * Erillisenä moduulina siksi, että tuonti kirjoittaa profiiliin myös kenttiä
 * joita lomake ei näytä (`kenttametatiedot`, `ytoLahteet`). Komponentin sisällä
 * ne on helppo unohtaa kenttä kerrallaan kopioitaessa, jolloin data katoaa
 * hiljaa eikä mikään tyyppi- tai skeematarkistus huomaa sitä. Tässä muodossa
 * kenttäjako on yksikkötestattavissa.
 */

import type { OpintopolkuHaeResponse, OpiskelijaProfiiliInput } from "@ostu/models";

/**
 * Profiilin juurikentät, joiden arvon Oma opintopolku -tuonti määrää. Tuonti
 * korvaa nämä kokonaan ja tyhjennys nollaa ne.
 */
export const OPINTOPOLKU_KENTAT = [
  "opinnot",
  "kenttametatiedot",
  "ytoLahteet",
  "opintopolkuHaettuAt",
] as const;

/**
 * Profiilin juurikentät, jotka opiskelija täyttää käsin. Tuonti ei saa koskea
 * näihin. Yhdessä {@link OPINTOPOLKU_KENTAT}:n kanssa nämä kattavat koko
 * profiilin – uusi kenttä on luokiteltava toiseen listaan (ks. yksikkötesti).
 */
export const KASIN_TAYTETTAVAT_KENTAT = [
  "opinnotUlkomailla",
  "luvatJaKortit",
  "tyokokemus",
  "onTyokokemusta",
] as const;

/** Tyhjä opintorakenne, jota lomake käyttää lähtötilana. */
const TYHJAT_OPINNOT: OpiskelijaProfiiliInput["opinnot"] = {
  perusKoulu: { valmistumisvuosi: null },
  koulutukset: [],
};

/** Yhdistää tuodun profiilin lomakkeen tilaan käsin täytettyjä kenttiä säilyttäen. */
export function yhdistaTuonti(
  edellinen: OpiskelijaProfiiliInput,
  tuotu: OpintopolkuHaeResponse["profiili"],
): OpiskelijaProfiiliInput {
  return {
    ...edellinen,
    opinnot: tuotu.opinnot as OpiskelijaProfiiliInput["opinnot"],
    kenttametatiedot: tuotu.kenttametatiedot,
    ytoLahteet: tuotu.ytoLahteet,
    opintopolkuHaettuAt: tuotu.opintopolkuHaettuAt,
  };
}

/**
 * Poistaa tuodun datan tilasta. Myös `ytoLahteet` on nollattava: muuten
 * edellisen tuonnin lähdeopinnot jäisivät ohjaamaan YTO-arviointia, vaikka
 * käyttäjä on juuri poistanut tuonnin. Sama koskee `opintopolkuHaettuAt`:ia —
 * hakupäivä poistetun tuonnin jäljiltä väittäisi, että opinnot ovat Opintopolusta.
 */
export function tyhjennaTuonti(edellinen: OpiskelijaProfiiliInput): OpiskelijaProfiiliInput {
  return {
    ...edellinen,
    opinnot: TYHJAT_OPINNOT,
    kenttametatiedot: undefined,
    ytoLahteet: undefined,
    opintopolkuHaettuAt: undefined,
  };
}
