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

import type { VastaaKysymykseenResponse } from "@ostu/models";

/**
 * Poista vastauksen diagnostinen analyysi (`intentio`, `analyysi`, `aihe`)
 * palvelimella, kun apuväline `HELPER_SHOW_ANSWER_ANALYSIS` on pois päältä.
 *
 * Tämä on operaattorin hallitsema ympäristölippu (luetaan `process.env`:stä,
 * EI käyttäjän `?helpers`-URL-overridesta), jotta LLM:n sisäistä päättelyä ei
 * koskaan välitetä selaimeen tuotannossa. `seuraavaToiminto` säilytetään, koska
 * käyttöliittymän ohjauslogiikka tarvitsee sen lipun tilasta riippumatta.
 *
 * `showAnswerAnalysis` annetaan parametrina (puhdas funktio, helppo testata);
 * tuotantokutsut välittävät `featureFlagsSnapshot().showAnswerAnalysis`.
 */
export function suodataVastausAnalyysi(
  response: VastaaKysymykseenResponse,
  showAnswerAnalysis: boolean,
): VastaaKysymykseenResponse {
  if (showAnswerAnalysis) return response;
  const analyysi = response.vastauksenAnalyysi;
  if (!analyysi) return response;
  if (!analyysi.seuraavaToiminto) {
    const { vastauksenAnalyysi: _hidden, ...rest } = response;
    return rest;
  }
  return { ...response, vastauksenAnalyysi: { seuraavaToiminto: analyysi.seuraavaToiminto } };
}
